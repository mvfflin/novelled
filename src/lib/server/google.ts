import { createHash, randomBytes } from "node:crypto";
import type { APIContext } from "astro";
import { getSecret } from "astro:env/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { login } from "./auth";
import { redis } from "./redis";

const callback = "/api/auth/callback/google";
const cookie = "novelled_google_state";
const lifetime = 600;
const random = () => randomBytes(32).toString("base64url");
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const destination = (value: unknown) => value === "/editor" ? "/editor" : "/profile";

function config(url: URL) {
  const id = getSecret("GOOGLE_CLIENT_ID");
  const secret = getSecret("GOOGLE_CLIENT_SECRET");
  if (!id || !secret) throw new Error("Konfigurasi Google tidak lengkap.");
  const origin = new URL(getSecret("NOVELLED_ORIGIN") || url.origin);
  const secure = origin.protocol === "https:";
  if (!secure && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) throw new Error("Gunakan HTTPS.");
  return { id, secret, secure, redirect: origin.origin + callback };
}

function redirect(location: string) {
  return new Response(null, {
    status: 303, headers: { Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

export async function startGoogle({ url, cookies }: APIContext) {
  const next = destination(url.searchParams.get("next"));
  try {
    const client = config(url);
    const state = random();
    const verifier = random();
    const nonce = random();
    await redis("SET", "oauth:" + state, JSON.stringify({ verifier, nonce, next }), "EX", lifetime);
    cookies.set(cookie, state, {
      path: callback, httpOnly: true, secure: client.secure, maxAge: lifetime, sameSite: "lax",
    });
    const params = new URLSearchParams({
      client_id: client.id, redirect_uri: client.redirect, response_type: "code",
      scope: "openid", prompt: "select_account", state, nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    });
    return redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params);
  } catch {
    return redirect(next + "?auth=unavailable");
  }
}

export async function finishGoogle({ url, cookies }: APIContext) {
  const state = url.searchParams.get("state");
  if (!state || !/^[\w-]{43}$/.test(state) || state !== cookies.get(cookie)?.value)
    return redirect("/profile?auth=expired");
  cookies.delete(cookie, { path: callback });
  let next = "/profile";
  try {
    const saved = await redis("GETDEL", "oauth:" + state);
    if (typeof saved !== "string") return redirect("/profile?auth=expired");
    const flow = JSON.parse(saved);
    next = destination(flow.next);
    const code = url.searchParams.get("code");
    if (!code || url.searchParams.has("error")) return redirect(next + "?auth=cancelled");
    const client = config(url);
    const result = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        code, code_verifier: flow.verifier, redirect_uri: client.redirect,
        client_id: client.id, client_secret: client.secret, grant_type: "authorization_code",
      }),
    });
    if (!result.ok) return redirect(next + "?auth=failed");
    const { id_token } = await result.json();
    const { payload } = await jwtVerify(id_token, keys, {
      algorithms: ["RS256"], issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: client.id, requiredClaims: ["sub", "exp", "iat", "nonce"], maxTokenAge: "10m", clockTolerance: 10,
    });
    if (!payload.sub || payload.nonce !== flow.nonce || (payload.azp && payload.azp !== client.id))
      return redirect(next + "?auth=failed");
    await login(cookies, payload.sub, client.secure);
    return redirect(next === "/editor" ? "/editor?auth=ready" : "/profile");
  } catch {
    return redirect(next + "?auth=failed");
  }
}
