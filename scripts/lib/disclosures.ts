import { cninfoIpoApi } from "../../config/sources";
import { canonicalUrl, cleanText, type RawStory } from "./parse";

/** The publisher exposes market-wide IPO notices via a form POST. */
export function disclosureRequest(sourceId: string, url: string) {
  if (sourceId !== "cninfo-ipo" || url !== cninfoIpoApi) return {};
  return {
    method: "POST",
    referrer: "https://www.cninfo.com.cn/new/commonUrl?url=disclosure/ipo/register",
    body: new URLSearchParams({
      tabName: "fulltext", column: "szse", category: "category_sf_szsh",
      stock: "", plate: "", searchkey: "", secid: "", seDate: "",
      pageNum: "1", pageSize: "30", sortName: "time", sortType: "desc", isHLtitle: "false",
    }),
  };
}

function cninfoNotices(text: string): RawStory[] {
  const payload: unknown = JSON.parse(text);
  if (!payload || typeof payload !== "object" || !("announcements" in payload)
    || !Array.isArray(payload.announcements)) throw new Error("巨潮公告列表格式异常");
  const notices: RawStory[] = [];
  for (const value of payload.announcements) {
    if (!value || typeof value !== "object") continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.announcementTitle !== "string" || typeof entry.adjunctUrl !== "string") continue;
    const url = canonicalUrl(entry.adjunctUrl, "https://static.cninfo.com.cn/");
    if (!url || !/^https?:\/\/static\.cninfo\.com\.cn\/finalpage\//i.test(url)) continue;
    const headline = cleanText(entry.announcementTitle);
    if (!headline) continue;
    const issuer = typeof entry.secName === "string" ? cleanText(entry.secName) : "";
    const title = issuer && !headline.startsWith(issuer) ? `${issuer}｜${headline}` : headline;
    const published = typeof entry.announcementTime === "number" ? entry.announcementTime : NaN;
    const date = new Date(published);
    notices.push({ title, url, excerpt: "", publishedAt: Number.isFinite(date.valueOf()) ? date.toISOString() : "" });
  }
  return notices;
}

const hkexColumns = ["新上市公告", "招股章程", "股份配发结果"];

/** Text in HKEX document links is just “下載”. Read the issuer and the document
 * category from that table row, while preserving the link to the original filing. */
function hkexNotices(text: string, base: string): RawStory[] {
  const notices: RawStory[] = [];
  for (const row of text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)) {
    const cells = Array.from(row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td\s*>/gi), (cell) => cell[1]);
    if (cells.length < 3) continue;
    const code = cleanText(cells[0]);
    const issuer = cleanText(cells[1]);
    if (!/^\d{1,5}$/.test(code) || !issuer) continue;
    for (const [index, cell] of cells.slice(2, 5).entries()) {
      const links = [...cell.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi)];
      for (const [part, link] of links.entries()) {
        const url = canonicalUrl(link[1], base);
        const path = /^https?:\/\/(?:[a-z0-9-]+\.)*hkexnews\.hk\/listedco\/listconews\/(?:sehk|gem)\/(\d{4})\/(\d{2})(\d{2})\//i.exec(url);
        if (!path) continue;
        const iso = `${path[1]}-${path[2]}-${path[3]}T00:00:00+08:00`;
        const timestamp = Date.parse(iso);
        const suffix = links.length > 1 ? `（${part + 1}/${links.length}）` : "";
        notices.push({
          title: `${issuer}（${code}）｜${hkexColumns[index]}${suffix}`,
          excerpt: "", url, publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "",
        });
      }
    }
  }
  return notices;
}

/** An undefined result lets ordinary RSSHub feeds use the universal parser. */
export function parseDisclosure(sourceId: string, requestUrl: string, text: string): RawStory[] | undefined {
  if (sourceId === "cninfo-ipo" && requestUrl === cninfoIpoApi) return cninfoNotices(text);
  if (sourceId === "hkex" && new URL(requestUrl).hostname === "www2.hkexnews.hk") {
    return hkexNotices(text, requestUrl);
  }
}
