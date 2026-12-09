import { fetch, ProxyAgent, type RequestInit } from "undici";
import { rsshubBaseUrl, rsshubMirrors, type IntelSource } from "../../config/sources";
import type { SourceHealth } from "../../lib/types";
import { disclosureRequest, parseDisclosure } from "./disclosures";
import { canonicalUrl, cleanText, newestDistinct, parseFeed, type RawStory } from "./parse";

const sourceTimeout = 12_000;
const proxies = new Map<string, ProxyAgent>();
const readerAgent = "Mozilla/5.0 (compatible; IntelRadar/1.0; personal RSS reader)";

function dispatcherFor(url: string) {
  const target = new URL(url);
  const hostname = target.hostname.toLowerCase();
  const exclusions = (process.env.NO_PROXY ?? process.env.no_proxy ?? "").toLowerCase().split(",");
  const direct = exclusions.some((entry) => {
    const rule = entry.trim().replace(/^\*?\./, "");
    return rule === "*" || (rule && [hostname, target.host].some((h) => h === rule || h.endsWith("." + rule)));
  });
  if (direct || ["localhost", "127.0.0.1", "[::1]"].includes(hostname)) return undefined;
  const http = process.env.HTTP_PROXY || process.env.http_proxy;
  const proxy = target.protocol === "https:" ? process.env.HTTPS_PROXY || process.env.https_proxy || http : http;
  if (!proxy) return undefined;
  let dispatcher = proxies.get(proxy);
  if (!dispatcher) {
    dispatcher = new ProxyAgent(proxy);
    proxies.set(proxy, dispatcher);
  }
  return dispatcher;
}

export class HttpError extends Error {
  constructor(public readonly status: number) { super("HTTP " + status); }
}

export async function requestText(url: string, init: RequestInit, limit = 4_000_000) {
  const response = await fetch(url, { ...init, dispatcher: dispatcherFor(url) });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new HttpError(response.status);
  }
  const reader = response.body.getReader();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error("响应超过大小上限");
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = Buffer.concat(chunks);
  const charset = /charset=["']?([\w.-]+)/i.exec(response.headers.get("content-type") ?? "")?.[1]
    ?? /(?:encoding|charset)=["']?([\w.-]+)/i.exec(body.subarray(0, 800).toString("latin1"))?.[1] ?? "utf-8";
  let text: string;
  try { text = new TextDecoder(charset).decode(body); }
  catch { text = body.toString("utf8"); }
  return { text, url: response.url };
}

export async function mapLimit<T, R>(values: readonly T[], limit: number, work: (value: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(values.length);
  let cursor = 0;
  async function worker() {
    while (cursor < values.length) {
      const index = cursor++;
      results[index] = await work(values[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker));
  return results;
}

function endpointLabel(url: string): string {
  const parsed = new URL(url);
  return parsed.protocol + "//" + parsed.host + parsed.pathname;
}

function endpointsFor(source: IntelSource): string[] {
  if (!source.rsshubRoute) return [...new Set([source.url, ...(source.fallbackUrls ?? [])])];
  const route = source.rsshubRoute.replace(/^\/+/, "");
  const bases = [rsshubBaseUrl, ...rsshubMirrors];
  return [...new Set([...bases.map((base) => base.replace(/\/+$/, "") + "/" + route), ...(source.fallbackUrls ?? [])])];
}

function errorReason(error: unknown): string {
  if (!(error instanceof Error)) return "请求失败";
  if (error.name === "TimeoutError" || error.name === "AbortError") return "请求超时";
  // undici's network error often has a terse message and a meaningful cause code.
  const cause = error.cause as NodeJS.ErrnoException | undefined;
  if (cause?.code && /^[A-Z0-9_]+$/.test(cause.code)) return cause.code;
  if (error instanceof HttpError || /[\u3400-\u9fff]/.test(error.message)) return error.message.slice(0, 120);
  return error.name === "SyntaxError" ? "响应格式错误" : "连接或解析失败";
}

async function hackerNews(text: string, deadline: number): Promise<RawStory[]> {
  const ids: unknown = JSON.parse(text);
  if (!Array.isArray(ids)) throw new Error("Hacker News 排行格式错误");
  const items: RawStory[] = [];
  // Sequential detail requests use the same worker slot and source deadline as the index.
  for (const id of ids.slice(0, 12)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0 || items.length >= 8) break;
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    try {
      const endpoint = "https://hacker-news.firebaseio.com/v0/item/" + id + ".json";
      const response = await requestText(endpoint, {
        signal: AbortSignal.timeout(Math.min(2500, remaining)), headers: { "user-agent": readerAgent },
      }, 250_000);
      const item = JSON.parse(response.text);
      if (!item || item.type !== "story" || item.dead || item.deleted || typeof item.title !== "string") continue;
      const url = canonicalUrl(typeof item.url === "string" ? item.url : "https://news.ycombinator.com/item?id=" + id);
      if (url) items.push({
        title: cleanText(item.title), url,
        excerpt: typeof item.text === "string" ? cleanText(item.text).slice(0, 1000) : "",
        publishedAt: typeof item.time === "number" ? new Date(item.time * 1000).toISOString() : "",
      });
    } catch {
      // Deleted stories and a timed-out detail request do not discard the remaining ranking.
    }
  }
  return items;
}

interface SourceResult { health: SourceHealth; stories: RawStory[] }

export async function collectSource(source: IntelSource): Promise<SourceResult> {
  const start = Date.now();
  const health: SourceHealth = {
    sourceId: source.id, name: source.name, section: source.section,
    status: source.enabled ? "failed" : "disabled", count: 0, latencyMs: 0,
  };
  if (!source.enabled) return { health, stories: [] };
  const attempts: string[] = [];
  try {
    const urls = endpointsFor(source);
    for (const [index, url] of urls.entries()) {
      const remaining = sourceTimeout - (Date.now() - start);
      if (remaining <= 0) break;
      // Reserve time for mirrors and the publisher's direct feed/HTML adapter.
      const timeout = Math.max(1, Math.floor(remaining / (urls.length - index)));
      try {
        health.endpoint = endpointLabel(url);
        const response = await requestText(url, {
          ...disclosureRequest(source.id, url),
          signal: AbortSignal.timeout(timeout),
          headers: {
            "user-agent": readerAgent,
            accept: "application/rss+xml, application/atom+xml, application/rdf+xml, application/xml, application/json, text/html;q=0.8, */*;q=0.5",
          },
        });
        const parsed = source.id === "hacker-news" && /^\s*\[/.test(response.text)
          ? await hackerNews(response.text, start + sourceTimeout)
          : parseDisclosure(source.id, url, response.text) ?? parseFeed(response.text, response.url, source);
        const stories = newestDistinct(parsed);
        if (!stories.length) throw new Error("未发现有效条目");
        health.status = "ok";
        health.count = stories.length;
        health.latencyMs = Date.now() - start;
        return { health, stories };
      } catch (error) {
        let host = "端点";
        try { host = new URL(url).host; } catch { /* malformed configuration */ }
        attempts.push(host + " · " + errorReason(error));
      }
    }
  } catch (error) {
    attempts.push(errorReason(error));
  }
  health.latencyMs = Date.now() - start;
  health.error = attempts.join(" / ") || "请求超时";
  return { health, stories: [] };
}
