import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { AstroCookies } from "astro";
import { db } from "./database";
import { redis } from "./redis";

export const staff = { owner: "Owner", admin: "Admin", moderator: "Moderator" };
export type User = { id: string; name: string; role: "member" | keyof typeof staff; nextSubmission: Date | null };

export function canModerate(user: User | null) {
  return !!user && Object.hasOwn(staff, user.role);
}

const cookie = "novelled_session";
const lifetime = 7 * 24 * 3600;
const sessionKey = (token: string) => "session:" + createHash("sha256").update(token).digest("hex");

export async function sessionUserId(cookies: AstroCookies) {
  const token = cookies.get(cookie)?.value;
  if (!token || !/^[a-f\d]{64}$/.test(token)) return null;
  const id = await redis("GET", sessionKey(token));
  return typeof id === "string" ? id : null;
}

export async function viewer(cookies: AstroCookies): Promise<User | null> {
  const id = await sessionUserId(cookies);
  if (!id) return null;
  // Read current privileges on every request so role revocation is immediate.
  const { rows } = await db().query<User>(`
    SELECT id, name, role, CASE WHEN next_submission_at > now() THEN next_submission_at END AS "nextSubmission"
    FROM novelled.accounts WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function logout(cookies: AstroCookies) {
  const token = cookies.get(cookie)?.value;
  if (token) await redis("DEL", sessionKey(token));
  cookies.delete(cookie, { path: "/" });
}

export async function login(cookies: AstroCookies, subject: string, secure: boolean) {
  const name = "pena_" + randomBytes(5).toString("hex");
  const { rows } = await db().query<{ id: string }>(`
    INSERT INTO novelled.accounts(id, google_sub, name) VALUES ($1, $2, $3)
    ON CONFLICT (google_sub) DO UPDATE SET google_sub = EXCLUDED.google_sub
    RETURNING id`, [randomUUID(), subject, name]);
  if (cookies.has(cookie)) await logout(cookies);
  const token = randomBytes(32).toString("hex");
  await redis("SET", sessionKey(token), rows[0].id, "EX", lifetime);
  cookies.set(cookie, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: lifetime });
}
