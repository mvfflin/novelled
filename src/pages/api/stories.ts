import { parseStory, storyError } from "../../lib/story";
import { sessionUserId } from "../../lib/server/auth";
import { post, reply } from "../../lib/server/request";
import { formatSubmissionTime, submit, validId } from "../../lib/server/stories";

export const prerender = false;

export const POST = post(async ({ cookies }, { id, author, story }) => {
  const userId = await sessionUserId(cookies);
  if (!userId || author !== userId)
    return reply({ error: "Sesi berubah. Masuk kembali dengan akun yang sama sebelum mengirim kisah." }, 401);
  if (typeof id !== "string" || !validId(id))
    return reply({ error: "Muat ulang editor lalu coba lagi." }, 400);
  const content = parseStory(story);
  if (!content) return reply({ error: "Format naskah tidak sesuai. Periksa isi kisah." }, 400);
  const error = storyError(content);
  if (error) return reply({ error }, 400);
  const result = await submit(userId, id, content);
  if (result.status === "limited") {
    const response = reply({
      error: `Anda bisa mengirim kisah lagi pada ${formatSubmissionTime(result.next)}.`,
      nextSubmissionAt: result.next.toISOString(),
    }, 429);
    response.headers.set("Retry-After", new Date(Math.ceil(result.next.getTime() / 1000) * 1000).toUTCString());
    return response;
  }
  if (result.status === "unavailable")
    return reply({ error: "Gemini belum bisa membuat ringkasan. Kisah belum terkirim. Coba lagi nanti." }, 503);
  if (result.status === "conflict")
    return reply({ error: "Draf ini sudah pernah dikirim. Periksa profil Anda." }, 409);
  return reply({ id, ...result.info }, 201);
});
