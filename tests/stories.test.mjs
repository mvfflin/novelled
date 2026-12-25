import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { advanceWeek, approve, base, database, gemini, setRole } from "./server.mjs";

function post(route, body, cookie = "", origin = base) {
  return fetch(base + "/api/" + route, {
    method: "POST", headers: { "Content-Type": "application/json", origin, cookie },
    body: JSON.stringify(body),
  });
}
const get = (path, cookie = "") => fetch(base + path, { headers: { cookie } });

async function account(name) {
  const registration = await fetch(base + "/api/auth/google", { redirect: "manual" });
  const url = approve(registration.headers.get("location"), name);
  const options = { redirect: "manual", headers: { cookie: registration.headers.get("set-cookie").split(";")[0] } };
  const callback = await fetch(url, options);
  assert.equal(callback.headers.get("location"), "/profile");
  const cookie = callback.headers.getSetCookie().find(c => c.startsWith("novelled_session=")).split(";")[0];
  const replay = await fetch(url, options);
  assert.equal(replay.headers.get("location"), "/profile?auth=expired");
  const row = (await database.query("SELECT * FROM novelled.accounts WHERE google_sub = $1", [name])).rows[0];
  assert.equal(row.role, "member");
  assert.ok(!("password" in row));
  return { cookie, id: row.id };
}

test("Google only, no local registration, wrong state and nonce rejected", async () => {
  for (const action of ["login", "register"]) assert.equal((await post("account", { action })).status, 400);
  const start = await fetch(base + "/api/auth/google?next=https://example.org", { redirect: "manual" });
  const url = approve(start.headers.get("location"), "uji_gagal", true);
  const invalid = await fetch(url, { redirect: "manual" });
  assert.equal(invalid.headers.get("location"), "/profile?auth=expired");
  const nonce = await fetch(url, { redirect: "manual", headers: { cookie: start.headers.get("set-cookie").split(";")[0] } });
  assert.equal(nonce.headers.get("location"), "/profile?auth=failed");
  assert.equal((await database.query("SELECT * FROM novelled.accounts")).rows.length, 0);
});

test("only a signed-in author can submit a valid story, with one reward per submission", async () => {
  const writer = await account("uji_penulis");
  const staff = await account("uji_staf");
  const { cookie, id: author } = writer;
  const id = randomUUID();
  const title = "Uji enkripsi judul";
  const lines = ["Perjalanan ke pasar pagi.", "Sore hari di Semarang.", "<b>Uji teks</b>"];
  const story = { title, paragraphs: lines.map(text => [{ text, bold: true }]) };
  const payload = { id, author, story };
  const submit = content => post("stories", { ...payload, story: content }, cookie);
  assert.equal((await post("stories", payload)).status, 401);
  assert.equal((await post("stories", payload, staff.cookie)).status, 401);
  assert.equal((await post("stories", payload, cookie, "https://example.org")).status, 403);
  assert.equal((await submit({ ...story, title: " " })).status, 400);
  assert.equal((await submit({ title, paragraphs: story.paragraphs.slice(0, 1) })).status, 400);
  assert.equal((await submit({ title, paragraphs: [...story.paragraphs, ...story.paragraphs] })).status, 400);
  const long = n => ({ title, paragraphs: [[{ text: "kata ".repeat(n) }], [{ text: "akhir" }]] });
  assert.equal((await submit(long(450))).status, 400);
  const key = process.env.NOVELLED_KEY;
  delete process.env.NOVELLED_KEY;
  assert.equal((await submit(story)).status, 503);
  process.env.NOVELLED_KEY = key;
  const count = async () => (await database.query("SELECT count(*)::int AS n FROM novelled.stories")).rows[0].n;
  assert.equal(await count(), 0);
  assert.equal(gemini.requests.length, 0);
  const result = gemini.result;
  for (const invalid of [{ topic: "Topik bebas", description: "Sesuatu." }, { topic: "Tradisi", description: "" },
    { topic: "Tradisi", description: "a".repeat(201) }, { topic: "Tradisi", description: "<script>" }]) {
    gemini.result = invalid;
    assert.equal((await submit(story)).status, 503);
  }
  assert.equal(await count(), 0);
  gemini.result = result;
  gemini.requests.length = 0;
  for (const response of await Promise.all([submit(story), submit(story)])) {
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { id, ...result });
  }
  assert.deepEqual(gemini.requests, [{ title, paragraphs: lines }]);
  assert.equal((await submit(story)).status, 201);
  assert.equal((await submit(long(449))).status, 409);
  const limited = await post("stories", { ...payload, id: randomUUID(), story: long(449) }, cookie);
  assert.equal(limited.status, 429);
  const deadline = Date.parse((await limited.json()).nextSubmissionAt);
  assert.ok(Math.abs(Date.parse(limited.headers.get("retry-after")) - deadline) < 1000);
  const created = (await database.query("SELECT created FROM novelled.stories WHERE id = $1", [id])).rows[0].created;
  assert.equal(deadline - created.getTime(), 168 * 3600000);
  assert.equal(gemini.requests.length, 1);
  await advanceWeek(author);
  assert.equal((await post("stories", { ...payload, id: randomUUID(), story: long(449) }, cookie)).status, 201);
  const stored = async () => (await database.query("SELECT * FROM novelled.stories WHERE id = $1", [id])).rows[0];
  const record = await stored();
  const encrypted = Buffer.concat([record.summary, record.payload]);
  for (const part of [title, ...lines, result.topic, result.description]) {
    assert.ok(!encrypted.includes(part));
  }
  assert.equal(await count(), 2);
  const profile = await (await get("/profile", cookie)).text();
  assert.match(profile, /Penulis/);
  assert.ok(profile.includes(result.topic) && profile.includes(result.description));
  assert.ok(!profile.includes(lines[0]));
  assert.equal((await get("/api/stories/" + id, staff.cookie)).status, 404);
  assert.equal((await get("/api/stories/" + id)).status, 401);
  assert.deepEqual((await (await get("/api/stories/" + id, cookie)).json()).paragraphs, story.paragraphs);
  assert.match(profile, /<dd[^>]*>20<\/dd>/);
  assert.ok(!(await (await get("/profile", staff.cookie)).text()).includes(title));
  const path = "/kisah/" + id;
  const page = await (await get(path)).text();
  assert.ok(page.includes(title) && page.includes(lines[0]));
  assert.ok(page.includes(result.topic) && page.includes(result.description));
  assert.ok(!page.includes(lines[2]));
  assert.equal((await get("/moderation")).status, 403);
  assert.equal((await get("/moderation", cookie)).status, 403);
  assert.equal((await post("moderation", { id, action: "delete", role: "admin" }, cookie)).status, 403);

  for (const role of ["owner", "admin", "moderator"]) {
    await setRole("uji_staf", role);
    assert.equal((await get("/moderation", staff.cookie)).status, 200);
    assert.equal((await post("moderation", { id, action: "hide" }, staff.cookie)).status, 200);
    assert.equal((await get("/api/stories/" + id, staff.cookie)).status, 200);
    assert.equal((await get("/api/stories/" + id, cookie)).status, 200);
    assert.equal((await get(path)).status, 404);
    assert.ok((await (await get("/profile", cookie)).text()).includes("Ditarik"));
    assert.equal((await post("moderation", { id, action: "restore" }, staff.cookie)).status, 200);
    assert.equal((await get(path)).status, 200);
  }
  assert.equal((await post("moderation", { id, action: "delete" }, staff.cookie)).status, 200);
  assert.equal((await stored()).payload, null);
  assert.equal((await stored()).summary, null);
  assert.equal((await get("/api/stories/" + id, staff.cookie)).status, 404);
  assert.equal((await get(path)).status, 404);
  assert.equal((await submit(story)).status, 409);
  assert.match(await (await get("/profile", cookie)).text(), /<dd[^>]*>20<\/dd>/);
  await setRole("uji_staf", "member");
  assert.equal((await get("/moderation", staff.cookie)).status, 403);
  await post("account", { action: "logout" }, cookie);
  assert.equal((await submit(story)).status, 401);
});

test("the weekly limit is per account and survives concurrent requests and moderation", async () => {
  const writer = await account("uji_minggu");
  const other = await account("uji_lain");
  const story = { title: "Halte dekat pasar", paragraphs: [[{ text: "Hujan." }], [{ text: "Kami berteduh." }]] };
  const send = (user, id = randomUUID()) => post("stories", { id, author: user.id, story }, user.cookie);
  const requests = gemini.requests.length;
  const pair = await Promise.all([send(writer), send(writer)]);
  assert.deepEqual(pair.map(r => r.status).sort(), [201, 429]);
  assert.equal(gemini.requests.length, requests + 1);
  const { id } = await pair.find(r => r.status === 201).json();
  assert.equal((await send(other, id)).status, 409);
  assert.equal((await send(other)).status, 201);
  await setRole("uji_lain", "admin");
  for (const action of ["hide", "delete"]) {
    assert.equal((await post("moderation", { id, action }, other.cookie)).status, 200);
    assert.equal((await send(writer)).status, 429);
  }
  await advanceWeek(writer.id);
  assert.equal((await send(writer)).status, 201);
});
