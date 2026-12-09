import { XMLParser } from "fast-xml-parser";
import type { IntelSource } from "../../config/sources";

export interface RawStory {
  title: string;
  url: string;
  excerpt: string;
  publishedAt: string;
}

type XmlNode = Record<string, unknown>;
const xml = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  processEntities: false,
});

const entities: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–",
  mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…",
};

function decode(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (original: string, entity: string) => {
    if (!entity.startsWith("#")) return entities[entity.toLowerCase()] ?? original;
    const n = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

function object(value: unknown): XmlNode {
  return value && typeof value === "object" && !Array.isArray(value) ? value as XmlNode : {};
}

function xmlText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(xmlText).join(" ");
  return Object.entries(object(value)).filter(([key]) => !key.startsWith("@_")).map(([, v]) => xmlText(v)).join(" ");
}

export function cleanText(value: string): string {
  return decode(decode(value.slice(0, 60_000)))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?(?:em|strong|b|i|span|mark|sub|sup)\b[^>]*>/gi, "")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/[\u0000-\u001f\u007f\u00ad\u200b-\u200d\ufeff\s]+/g, " ").trim();
}

export function normalizedTitle(title: string): string {
  return title.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function canonicalUrl(raw: string, base?: string): string {
  if (!raw?.trim()) return "";
  try {
    const url = new URL(decode(raw.trim()), base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid|rss_source)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.toString();
  } catch {
    return "";
  }
}

function asList(value: unknown): unknown[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function dateFrom(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
}

function storyLink(node: XmlNode, base: string): string {
  for (const candidate of asList(node.link)) {
    const link = object(candidate);
    if (link["@_rel"] && link["@_rel"] !== "alternate") continue;
    const href = link["@_href"] ?? xmlText(candidate);
    if (typeof href === "string" && href) {
      const linkBase = typeof link["@_base"] === "string" ? canonicalUrl(link["@_base"], base) : "";
      const url = canonicalUrl(href, linkBase || base);
      if (url) return url;
    }
  }
  for (const value of [node["@_about"], xmlText(node.guid), xmlText(node.id)]) {
    if (typeof value === "string" && /^https?:\/\//i.test(value)) return canonicalUrl(value);
  }
  return "";
}

function parseXml(text: string, base: string): RawStory[] {
  // No publisher feed needs a custom DTD. Reject it before parsing.
  if (/<!ENTITY\s/i.test(text)) throw new Error("不支持自定义 XML 实体");
  const doc = object(xml.parse(text));
  const rss = object(object(doc.rss).channel);
  const atom = object(doc.feed);
  const rdf = object(doc.RDF);
  const feedBase = typeof atom["@_base"] === "string" ? canonicalUrl(atom["@_base"], base) : "";
  return asList(rss.item ?? atom.entry ?? rdf.item).slice(0, 500).flatMap((entry) => {
    const node = object(entry);
    const rawTitle = Array.isArray(node.title) ? node.title.find((v) => cleanText(xmlText(v))) : node.title;
    const title = cleanText(xmlText(rawTitle)).slice(0, 600);
    const entryBase = typeof node["@_base"] === "string" ? canonicalUrl(node["@_base"], feedBase || base) : "";
    const url = storyLink(node, entryBase || feedBase || base);
    if (!title || !url) return [];
    return [{
      title, url,
      excerpt: cleanText(xmlText(node.description ?? node.summary ?? node.encoded ?? node.content ?? "")).slice(0, 1000),
      publishedAt: dateFrom(xmlText(node.pubDate ?? node.published ?? node.date ?? node.updated)),
    }];
  });
}

function attribute(attributes: string, name: string): string {
  const match = new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i").exec(attributes);
  return match?.[1] || match?.[2] || match?.[3] || "";
}

function parseHtml(text: string, base: string, source: IntelSource): RawStory[] {
  // Require a publisher-specific article path. This prevents bot challenges,
  // navigation links and generic landing pages being counted as articles.
  if (!source.htmlPattern) return [];
  const pathPattern = new RegExp(source.htmlPattern, "i");
  const hosts = [new URL(base).hostname, new URL(source.website).hostname].map((host) => host.replace(/^www\./, ""));
  const stories: RawStory[] = [];
  const html = text.replace(/<(script|style|nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  for (const match of html.matchAll(/<a\b([^>]{0,5000})>([\s\S]*?)<\/a\s*>/gi)) {
    const href = attribute(match[1], "href").trim();
    if (!href || href.startsWith("#")) continue;
    const url = canonicalUrl(href, base);
    if (!url) continue;
    const article = new URL(url);
    if (!hosts.some((host) => article.hostname === host || article.hostname.endsWith("." + host))) continue;
    if (!pathPattern.test(article.pathname)) continue;
    const title = cleanText(attribute(match[1], "title") || match[2]).slice(0, 600);
    if (title.length < 5) continue;
    stories.push({ title, url, publishedAt: "", excerpt: "" });
    if (stories.length >= 120) break;
  }
  return stories;
}

export function parseFeed(text: string, base: string, source: IntelSource): RawStory[] {
  if (/<(?:[\w.-]+:)?(?:rss|feed|RDF)(?:\s|>)/i.test(text.slice(0, 12_000))) return parseXml(text, base);
  if (/<(?:!doctype\s+html|html|body)\b/i.test(text.slice(0, 12_000))) return parseHtml(text, base, source);
  throw new Error("响应不是可识别的 RSS、Atom、RDF 或出版方页面");
}

export function newestDistinct(stories: RawStory[], cap = 8): RawStory[] {
  const urls = new Set<string>();
  const titles = new Set<string>();
  return stories.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).filter((story) => {
    const title = normalizedTitle(story.title);
    if (!title || urls.has(story.url) || titles.has(title)) return false;
    urls.add(story.url);
    titles.add(title);
    return true;
  }).slice(0, cap);
}
