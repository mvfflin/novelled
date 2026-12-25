import type { APIRoute } from "astro";
import { sessionUserId } from "../../../lib/server/auth";
import { body } from "../../../lib/server/stories";
import { reply } from "../../../lib/server/request";

export const prerender = false;

export const GET: APIRoute = async ({ cookies, params }) => {
  try {
    const userId = await sessionUserId(cookies);
    if (!userId) return reply({ error: "Masuk kembali untuk membaca kisah." }, 401);
    const paragraphs = await body(userId, params.id!);
    return paragraphs ? reply({ paragraphs }) : reply({ error: "Kisah tidak tersedia." }, 404);
  } catch {
    return reply({ error: "Kisah belum bisa dimuat." }, 503);
  }
};
