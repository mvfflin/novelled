import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { after, mock } from "node:test";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

process.env.NOVELLED_KEY = randomBytes(32).toString("hex");
process.env.DATABASE_URL = "postgresql://localhost/test";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-only";
process.env.GEMINI_API_KEY = "test-gemini";
process.env.GEMINI_MODEL = "gemini-helium";
process.env.UPSTASH_REDIS_REST_URL = "https://test.invalid";
process.env.UPSTASH_REDIS_REST_TOKEN = "test-redis";
export const database = new PGlite();
await database.exec(await readFile(new URL("../scripts/schema.sql", import.meta.url), "utf8"));
mock.method(pg.Pool.prototype, "query", async (sql, params) => {
  const data = await database.query(sql, params);
  return { rows: data.rows, rowCount: data.affectedRows };
});
export const setRole = (subject, role) => database.query(
  "UPDATE novelled.accounts SET role = $1 WHERE google_sub = $2", [role, subject]);
export async function advanceWeek(author) {
  await database.query("UPDATE novelled.stories SET created = created - interval '168 hours' WHERE user_id = $1", [author]);
  await database.query("UPDATE novelled.accounts SET next_submission_at = next_submission_at - interval '168 hours' WHERE id = $1", [author]);
}

export const gemini = {
  requests: [],
  result: { topic: "Transportasi", description: "Penulis berkisah tentang perjalanan pagi di kota." },
  failNext: false,
};

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = await exportJWK(publicKey);
const flows = new Map();
const store = new Map();
export function approve(location, subject, badNonce = false) {
  const url = new URL(location);
  assert.equal(url.origin, "https://accounts.google.com");
  const params = url.searchParams;
  assert.equal(params.get("scope"), "openid");
  assert.equal(params.get("code_challenge_method"), "S256");
  const redirect = new URL(params.get("redirect_uri"));
  assert.equal(redirect.origin, base);
  const code = randomUUID();
  flows.set(code, { subject, params, badNonce });
  redirect.searchParams.set("code", code);
  redirect.searchParams.set("state", params.get("state"));
  return redirect.href;
}

const local = globalThis.fetch;
mock.method(globalThis, "fetch", async (input, options) => {
  const url = new URL(input);
  if (url.origin === base) return local(input, options);
  if (url.href === "https://generativelanguage.googleapis.com/v1beta/interactions") {
    assert.equal(options.headers["x-goog-api-key"], "test-gemini");
    const request = JSON.parse(options.body);
    assert.equal(request.model, "gemini-helium");
    assert.equal(request.store, false);
    assert.equal(request.response_format.mime_type, "application/json");
    for (const topic of ["Pemerintahan", "Tradisi", "Fasilitas"]) {
      assert.ok(request.response_format.schema.properties.topic.enum.includes(topic));
    }
    gemini.requests.push(JSON.parse(request.input));
    if (gemini.failNext) {
      gemini.failNext = false;
      return new Response(null, { status: 503 });
    }
    return Response.json({ status: "completed", steps: [
      { type: "model_output", content: [{ type: "text", text: JSON.stringify(gemini.result) }] },
    ] });
  }
  if (url.origin === "https://test.invalid") {
    assert.equal(options.headers.Authorization, "Bearer test-redis");
    const [op, key, value, ex, ttl] = JSON.parse(options.body);
    if (op === "SET") {
      assert.equal(ex, "EX");
      assert.equal(ttl, key.includes(":oauth:") ? 600 : 604800);
      store.set(key, value);
      return Response.json({ result: "OK" });
    }
    const result = store.get(key) ?? null;
    if (op === "GETDEL" || op === "DEL") store.delete(key);
    return Response.json({ result });
  }
  if (url.href === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [jwk] });
  assert.equal(url.href, "https://oauth2.googleapis.com/token");
  const form = options.body;
  const { subject, params, badNonce } = flows.get(form.get("code"));
  flows.delete(form.get("code"));
  assert.equal(form.get("client_secret"), "test-only");
  assert.equal(form.get("redirect_uri"), params.get("redirect_uri"));
  assert.equal(createHash("sha256").update(form.get("code_verifier")).digest("base64url"), params.get("code_challenge"));
  const id_token = await new SignJWT({ nonce: badNonce ? "unrelated" : params.get("nonce") })
    .setProtectedHeader({ alg: "RS256" }).setSubject(subject).setIssuedAt().setExpirationTime("5m")
    .setIssuer("https://accounts.google.com").setAudience("test-client").sign(privateKey);
  return Response.json({ id_token });
});
process.env.ASTRO_NODE_AUTOSTART = "disabled";
process.env.HOST = "127.0.0.1";
process.env.PORT = "0";
const { startServer } = await import("../dist/server/entry.mjs");
const { server } = startServer();
await once(server.server, "listening");
export const base = "http://127.0.0.1:" + server.server.address().port;
process.env.NOVELLED_ORIGIN = base;
after(async () => {
  await server.stop();
  await database.close();
  mock.restoreAll();
});
