import type { APIContext, APIRoute } from "astro";
import { getSecret } from "astro:env/server";

export function reply(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function post(handler: (context: APIContext, body: Record<string, unknown>) => Response | Promise<Response>): APIRoute {
  return async (context) => {
    const { request, url } = context;
    const origin = getSecret("NOVELLED_ORIGIN") || url.origin;
    if (request.headers.get("origin") !== origin)
      return reply({ error: "Kirim permintaan dari halaman Novelled." }, 403);
    if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body)
      return reply({ error: "Format kiriman tidak sesuai." }, 415);
    let data;
    try {
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of request.body) {
        size += chunk.byteLength;
        if (size > 192000) return reply({ error: "Kiriman terlalu besar. Kurangi panjang teks atau pemformatan." }, 413);
        chunks.push(chunk);
      }
      data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    } catch {
      return reply({ error: "Kiriman tidak terbaca. Coba lagi." }, 400);
    }
    try {
      return await handler(context, data);
    } catch {
      return reply({ error: "Server belum bisa menyimpan perubahan. Coba lagi nanti." }, 503);
    }
  };
}
