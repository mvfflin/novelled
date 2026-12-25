export const MIN_PARAGRAPHS = 2;
export const MAX_PARAGRAPHS = 4;
export const MAX_WORDS = 450;
export const MAX_TITLE = 120;
export const POINTS = 10;

export type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };
export type Story = { title: string; paragraphs: Run[][] };

export function paragraphText(paragraph: Run[]) {
  return paragraph.map((run) => run.text).join("").trim();
}

export function counts(paragraphs: Run[][]) {
  const lines = paragraphs.map(paragraphText).filter(Boolean);
  const words = lines.join(" ").match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:[-'’][\p{L}\p{N}\p{M}]+)*/gu);
  return { words: words?.length ?? 0, paragraphs: lines.length };
}

export function storyError({ title, paragraphs }: Story) {
  const n = counts(paragraphs);
  if (!title.trim() || title.length > MAX_TITLE || /[\r\n]/.test(title))
    return `Tulis judul dalam satu baris, maksimal ${MAX_TITLE} karakter.`;
  if (n.paragraphs < MIN_PARAGRAPHS || n.paragraphs > MAX_PARAGRAPHS)
    return `Tulis ${MIN_PARAGRAPHS} sampai ${MAX_PARAGRAPHS} paragraf. Tekan Enter untuk memulai paragraf baru.`;
  if (paragraphs.some((line) => !/[\p{L}\p{N}]/u.test(paragraphText(line))))
    return "Tulis setidaknya satu kata di setiap paragraf.";
  if (n.words > MAX_WORDS) return `Kurangi ${n.words - MAX_WORDS} kata agar kisah bisa dikirim.`;
  if (JSON.stringify(paragraphs).length > 60000)
    return "Naskah terlalu besar. Kurangi panjang teks atau pemformatan.";
}

export function parseStory(input: unknown): Story | null {
  if (!input || typeof input !== "object" || !("title" in input) || typeof input.title !== "string"
    || !("paragraphs" in input) || !Array.isArray(input.paragraphs)) return null;
  const paragraphs: Run[][] = [];
  for (const line of input.paragraphs) {
    if (!Array.isArray(line)) return null;
    const runs: Run[] = [];
    for (const run of line) {
      if (typeof run?.text !== "string" || /[\r\n\u2028\u2029]/.test(run.text)) return null;
      const clean: Run = { text: run.text };
      if (run.bold === true) clean.bold = true;
      if (run.italic === true) clean.italic = true;
      if (run.underline === true) clean.underline = true;
      runs.push(clean);
    }
    if (paragraphText(runs)) paragraphs.push(runs);
  }
  return { title: input.title.trim(), paragraphs };
}
