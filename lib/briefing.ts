/** Count Unicode code points so a shortened preview never splits a surrogate pair. */
export function excerptPreview(text: string): string {
  const characters = Array.from(text.trim());
  return characters.length > 240
    ? characters.slice(0, 239).join("").trimEnd() + "…"
    : characters.join("");
}

export function endChineseSentence(text: string): string {
  const clean = text.trimEnd();
  if (!clean || /[。！？]$/u.test(clean)) return clean;
  if (/[!?]$/u.test(clean)) return clean.slice(0, -1) + (clean.endsWith("?") ? "？" : "！");
  return clean.replace(/[.,;:，、；：…]+$/u, "").trimEnd() + "。";
}

export function articleUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value) || /\s/u.test(value)) return;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return value;
  } catch { /* Invalid publisher links are rendered as text. */ }
}
