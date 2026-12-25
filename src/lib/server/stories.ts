import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getSecret } from "astro:env/server";
import { counts, paragraphText, type Story } from "../story";
import { canModerate, type User } from "./auth";
import { db } from "./database";
import { describeStory, type StoryInfo } from "./gemini";

type Summary = { title: string; words: number; info?: StoryInfo };
type Row = {
  id: string;
  user_id: string;
  name: string;
  created: Date;
  state: "published" | "hidden";
  summary: Uint8Array;
  payload: Uint8Array;
};

function key() {
  const value = getSecret("NOVELLED_KEY");
  if (!value || !/^[a-f\d]{64}$/i.test(value)) throw new Error("NOVELLED_KEY tidak valid.");
  return Buffer.from(value, "hex");
}

function seal(value: Summary | Story["paragraphs"], field: string, id: string, author: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(`novelled:v1:${field}:${id}:${author}`));
  const data = cipher.update(JSON.stringify(value), "utf8");
  return Buffer.concat([iv, data, cipher.final(), cipher.getAuthTag()]);
}

function open(row: Row, field: "summary" | "payload") {
  const bytes = row[field];
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(`novelled:v1:${field}:${row.id}:${row.user_id}`));
  decipher.setAuthTag(bytes.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString("utf8"));
}

function read(row: Row) {
  const { title, info } = open(row, "summary") as Summary;
  const story: Story = { title, paragraphs: open(row, "payload") };
  return { story, info };
}

export const validId = (id: string) => /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(id);

export function formatSubmissionTime(date: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long", timeStyle: "medium", timeZone: "Asia/Jakarta",
  }).format(date) + " WIB";
}

type Result =
  | { status: "sent"; info?: StoryInfo }
  | { status: "limited"; next: Date }
  | { status: "conflict" }
  | { status: "unavailable" };

async function previous(author: string, id: string, story: Story): Promise<Result | null> {
  const { rows } = await db().query<Row & { next: Date | null }>(`
    SELECT s.id, s.user_id, s.state, s.summary, s.payload,
      CASE WHEN a.next_submission_at > now() THEN a.next_submission_at END AS next
    FROM novelled.accounts a LEFT JOIN novelled.stories s ON s.id = $2 AND s.user_id = a.id
    WHERE a.id = $1`, [author, id]);
  const row = rows[0];
  if (!row) throw new Error("Akun tidak tersedia.");
  if (row.id) {
    if (row.state !== "published") return { status: "conflict" };
    const stored = read(row);
    if (JSON.stringify(stored.story) !== JSON.stringify(story)) return { status: "conflict" };
    return { status: "sent", info: stored.info };
  }
  return row.next ? { status: "limited", next: row.next } : null;
}

async function publish(author: string, id: string, story: Story): Promise<Result> {
  const prior = await previous(author, id, story);
  if (prior) return prior;
  const payload = seal(story.paragraphs, "payload", id, author);
  let info: StoryInfo;
  try {
    info = await describeStory(story.title, story.paragraphs.map(paragraphText),
      getSecret("GEMINI_API_KEY"), getSecret("GEMINI_MODEL"));
  } catch {
    return { status: "unavailable" };
  }
  const summary = { title: story.title, words: counts(story.paragraphs).words, info };
  // PostgreSQL rechecks the time after a concurrent update. A failed insert rolls back the deadline too.
  try {
    const result = await db().query(`
      WITH eligible AS (
        UPDATE novelled.accounts SET next_submission_at = now() + interval '168 hours'
        WHERE id = $1 AND (next_submission_at IS NULL OR next_submission_at <= now())
        RETURNING id
      )
      INSERT INTO novelled.stories(id, user_id, summary, payload)
      SELECT $2, eligible.id, $3, $4 FROM eligible RETURNING id`,
      [author, id, seal(summary, "summary", id, author), payload]);
    if (result.rows.length) return { status: "sent", info };
  } catch (error) {
    if ((error as { code?: string }).code !== "23505") throw error;
  }
  return await previous(author, id, story) ?? { status: "conflict" };
}

// Coalesce overlapping submissions locally to avoid sending the same draft to Gemini twice.
const pending = new Map<string, Promise<Result>>();
export async function submit(author: string, id: string, story: Story): Promise<Result> {
  const active = pending.get(author);
  if (active) {
    await active;
    return await previous(author, id, story) ?? { status: "unavailable" };
  }
  const attempt = publish(author, id, story);
  pending.set(author, attempt);
  try {
    return await attempt;
  } finally {
    pending.delete(author);
  }
}

export async function published(id: string) {
  if (!validId(id)) return null;
  const { rows } = await db().query<Row>(`SELECT s.*, a.name FROM novelled.stories s
    JOIN novelled.accounts a ON s.user_id = a.id WHERE s.id = $1 AND s.state = 'published'`, [id]);
  const row = rows[0];
  return row ? { name: row.name, created: row.created, ...read(row) } : null;
}

export async function body(viewerId: string, id: string): Promise<Story["paragraphs"] | null> {
  if (!validId(id)) return null;
  const { rows } = await db().query<Row>(`SELECT id, user_id, payload FROM novelled.stories
    WHERE id = $1 AND state <> 'deleted' AND (user_id = $2 OR EXISTS (
      SELECT 1 FROM novelled.accounts WHERE id = $2 AND role IN ('admin','moderator','owner')
    ))`, [id, viewerId]);
  return rows[0] ? open(rows[0], "payload") : null;
}

export async function submissions(user: User) {
  const { rows } = await db().query("SELECT count(*) AS n FROM novelled.stories WHERE user_id = $1", [user.id]);
  return Number(rows[0].n);
}

export async function list(user: User, scope: "mine" | "moderation", page: number) {
  if (scope === "moderation" && !canModerate(user)) throw new Error("Akses ditolak.");
  const mine = scope === "mine";
  const limit = 12;
  const { rows } = await db().query<Row>(`
    SELECT s.id, s.user_id, s.created, s.state, s.summary, a.name FROM novelled.stories s
    JOIN novelled.accounts a ON s.user_id = a.id
    WHERE s.state <> 'deleted' ${mine ? "AND s.user_id = $3" : ""}
    ORDER BY s.created DESC, s.id LIMIT $1 OFFSET $2`,
    [limit + 1, limit * (page - 1), ...(mine ? [user.id] : [])]);
  const items = rows.slice(0, limit).map(row => {
    const { id, name, created, state } = row;
    const { title, words, info } = open(row, "summary") as Summary;
    return { id, name, created, state, title, words, info };
  });
  return { items, more: rows.length > limit };
}

export async function moderate(user: User, id: string, action: unknown) {
  if (!canModerate(user) || !validId(id)) return false;
  const next = action === "hide" ? "hidden" : action === "restore" ? "published" : action === "delete" ? "deleted" : null;
  if (!next) return false;
  const result = await db().query(`
    UPDATE novelled.stories SET state = $1,
      summary = CASE WHEN $1 = 'deleted' THEN NULL ELSE summary END,
      payload = CASE WHEN $1 = 'deleted' THEN NULL ELSE payload END
    WHERE id = $2 AND state <> 'deleted' AND state <> $1
      AND EXISTS (SELECT 1 FROM novelled.accounts WHERE id = $3 AND role IN ('admin','moderator','owner'))`,
    [next, id, user.id]);
  return !!result.rowCount;
}
