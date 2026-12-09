import type { IntelItem } from "../../lib/types";
import { HttpError, mapLimit, requestText } from "./fetcher";
import { cleanText } from "./parse";

const defaultEndpoint = "https://api.mymemory.translated.net/get";
const quotaWarning = /MYMEMORY WARNING|QUERY LENGTH LIMIT/i;

function hasHan(text: string): boolean {
  return /\p{Script=Han}/u.test(text);
}

function clipQuery(text: string, maxChars = 450): string {
  const cleaned = cleanText(text);
  const chars = Array.from(cleaned);
  if (chars.length <= maxChars) return cleaned;
  const sliced = chars.slice(0, maxChars).join("");
  const lastSpace = sliced.lastIndexOf(" ");
  return lastSpace > maxChars * 0.6 ? sliced.slice(0, lastSpace).trim() : sliced.trim();
}

export interface TranslationResult {
  text: string;
  quotaExceeded?: boolean;
  failed?: boolean;
}

/**
 * Translate a short English headline or excerpt into Chinese using the MyMemory API.
 * Fails softly on network or quota issues so feed ingestion never breaks.
 */
export async function translateTextEnToZh(text: string): Promise<TranslationResult> {
  const query = clipQuery(text);
  if (!query || hasHan(query)) return { text: query };

  const base = (process.env.MYMEMORY_API_URL?.trim() || defaultEndpoint).replace(/\?+$/, "");
  const params = new URLSearchParams({ q: query, langpair: "en|zh-CN" });
  const email = process.env.MYMEMORY_EMAIL?.trim();
  if (email) params.set("de", email);

  try {
    const response = await requestText(
      `${base}?${params.toString()}`,
      { method: "GET", redirect: "error", signal: AbortSignal.timeout(8_000) },
      128_000,
    );
    const payload = JSON.parse(response.text) as {
      responseStatus?: number | string;
      responseData?: { translatedText?: unknown };
    };
    const raw = typeof payload?.responseData?.translatedText === "string"
      ? cleanText(payload.responseData.translatedText)
      : "";
    if (Number(payload?.responseStatus) === 429 || quotaWarning.test(raw)) {
      return { text: "", quotaExceeded: true };
    }
    return raw && hasHan(raw) ? { text: raw } : { text: "" };
  } catch (error) {
    if (error instanceof HttpError && error.status === 429) {
      return { text: "", quotaExceeded: true };
    }
    return { text: "", failed: true };
  }
}

/**
 * Auto-translate newly arrived English items when no LLM API key is configured.
 * Set AUTO_TRANSLATE=false to disable third-party machine translation in excerpt mode.
 * Leaves `aiEnriched` as `false` so a later LLM run can still upgrade them.
 */
export async function translateEnglishItems(items: IntelItem[]): Promise<number> {
  if (process.env.AUTO_TRANSLATE?.trim().toLowerCase() === "false") return 0;

  const pending = items.filter(
    (item) => !hasHan(item.summaryZh) || (!!item.businessNote && !hasHan(item.businessNote)),
  );
  if (!pending.length) return 0;

  let stop = false;
  let consecutiveFailures = 0;
  let translated = 0;

  await mapLimit(pending, 4, async (item) => {
    if (stop) return;
    let itemChanged = false;

    if (!hasHan(item.summaryZh)) {
      const titleRes = await translateTextEnToZh(item.title);
      if (titleRes.quotaExceeded) {
        stop = true;
        return;
      }
      if (titleRes.failed) {
        if (++consecutiveFailures >= 3) stop = true;
        return;
      }
      consecutiveFailures = 0;
      if (titleRes.text) {
        item.summaryZh = titleRes.text;
        itemChanged = true;
      }
    }

    if (!stop && item.businessNote && !hasHan(item.businessNote)) {
      const noteRes = await translateTextEnToZh(item.businessNote);
      if (noteRes.quotaExceeded) {
        stop = true;
      } else if (noteRes.failed) {
        if (++consecutiveFailures >= 3) stop = true;
      } else {
        consecutiveFailures = 0;
        if (noteRes.text) {
          item.businessNote = noteRes.text;
          itemChanged = true;
        }
      }
    }

    if (itemChanged) translated++;
  });

  return translated;
}
