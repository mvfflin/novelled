import { logout } from "../../lib/server/auth";
import { post, reply } from "../../lib/server/request";

export const prerender = false;

export const POST = post(async ({ cookies }, { action }) => {
  if (action !== "logout") return reply({ error: "Masuk hanya tersedia melalui Google." }, 400);
  await logout(cookies);
  return reply({ ok: true });
});
