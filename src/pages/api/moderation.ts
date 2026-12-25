import { canModerate, viewer } from "../../lib/server/auth";
import { post, reply } from "../../lib/server/request";
import { moderate } from "../../lib/server/stories";

export const prerender = false;

export const POST = post(async ({ cookies }, { action, id }) => {
  const user = await viewer(cookies);
  if (!user || !canModerate(user)) return reply({ error: "Akses moderasi ditolak." }, 403);
  if (typeof id !== "string" || !await moderate(user, id, action))
    return reply({ error: "Kisah atau statusnya sudah berubah. Muat ulang halaman." }, 409);
  return reply({ ok: true });
});
