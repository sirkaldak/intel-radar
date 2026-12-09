import assert from "node:assert/strict";
import test from "node:test";
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from "undici";
import type { IntelSource } from "../config/sources";
import type { IntelSnapshot, SourceHealth } from "../lib/types";
import { enrich } from "../scripts/lib/llm";
import { rawItem } from "../scripts/lib/refresh";

const wsj: IntelSource = {
  id: "wsj-markets", name: "WSJ Markets", section: "investing", kind: "rss",
  url: "https://wsj.test/feed", website: "https://wsj.test", lang: "en", enabled: true,
};
const health: SourceHealth[] = [{
  sourceId: wsj.id, name: wsj.name, section: wsj.section, status: "ok", count: 2, latencyMs: 5,
}];

test("zero-key enrich preserves existing Chinese translations and auto-translates new English items", async (t) => {
  const env = process.env;
  const dispatcher = getGlobalDispatcher();
  const agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
  process.env = { ...env, LLM_API_KEY: "", GEMINI_API_KEY: "", LLM_BASE_URL: "", NO_PROXY: "*" };
  t.after(async () => {
    process.env = env;
    setGlobalDispatcher(dispatcher);
    await agent.close();
  });

  const existingStory = {
    title: "Fed holds rates steady",
    url: "https://wsj.test/fed",
    publishedAt: "2026-12-08T08:00:00Z",
    excerpt: "Officials signaled patience on further cuts.",
  };
  const newStory = {
    title: "European stocks rise as focus turns to Fed",
    url: "https://wsj.test/eu-stocks",
    publishedAt: "2026-12-08T09:00:00Z",
    excerpt: "Defense shares led the gains across Frankfurt and Paris.",
  };

  const cachedRow = {
    ...rawItem(existingStory, wsj),
    summaryZh: "WSJ报道，美联储维持基准利率不变。",
    businessNote: "官员释放对进一步降息保持耐心的信号。",
    importance: 4,
    tags: ["美联储", "利率"],
    aiEnriched: true,
    briefingVersion: 2 as const,
  };
  const freshExisting = rawItem(existingStory, wsj);
  const freshNew = rawItem(newStory, wsj);

  const previous: IntelSnapshot = {
    version: 1,
    updatedAt: "2026-12-08T08:30:00Z",
    sourceHealth: health,
    ai: { enabled: true, provider: "antigravity", model: "gemini-flash" },
    items: [cachedRow],
    dailySynthesis: { highlights: [], crossSection: "" },
  };

  const mymemory = agent.get("https://api.mymemory.translated.net");
  mymemory
    .intercept({ path: /^\/get\?/, method: "GET" })
    .reply(200, { responseStatus: 200, responseData: { translatedText: "随着市场焦点转向美联储，欧洲股市上涨" } });
  mymemory
    .intercept({ path: /^\/get\?/, method: "GET" })
    .reply(200, { responseStatus: 200, responseData: { translatedText: "国防股领涨法兰克福和巴黎股市。" } });

  const result = await enrich([freshExisting, freshNew], health, previous);

  // Existing Chinese item must be preserved, not wiped back to English
  assert.equal(freshExisting.summaryZh, cachedRow.summaryZh);
  assert.equal(freshExisting.businessNote, cachedRow.businessNote);
  assert.equal(freshExisting.aiEnriched, true);

  // Newly arrived English item must be translated to Chinese
  assert.equal(freshNew.summaryZh, "随着市场焦点转向美联储，欧洲股市上涨");
  assert.equal(freshNew.businessNote, "国防股领涨法兰克福和巴黎股市。");
  assert.equal(freshNew.aiEnriched, false);

  assert.equal(result.dailySynthesis.majorEvents?.[0]?.headline, cachedRow.summaryZh);
  agent.assertNoPendingInterceptors();
});

test("zero-key translation stops gracefully on MyMemory quota warning or HTTP 429", async (t) => {
  const env = process.env;
  const dispatcher = getGlobalDispatcher();
  const agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
  process.env = { ...env, LLM_API_KEY: "", GEMINI_API_KEY: "", LLM_BASE_URL: "", NO_PROXY: "*" };
  t.after(async () => {
    process.env = env;
    setGlobalDispatcher(dispatcher);
    await agent.close();
  });

  const item1 = rawItem({
    title: "Copper prices climb on supply disruption",
    url: "https://wsj.test/copper",
    publishedAt: "2026-12-08T09:00:00Z",
    excerpt: "",
  }, wsj);

  const mymemory = agent.get("https://api.mymemory.translated.net");
  mymemory
    .intercept({ path: /^\/get\?/, method: "GET" })
    .reply(429, { responseStatus: 429, responseData: { translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS" } });

  const previous: IntelSnapshot = {
    version: 1,
    updatedAt: "2026-12-08T08:30:00Z",
    sourceHealth: health,
    ai: { enabled: false, provider: "", model: "" },
    items: [],
    dailySynthesis: { highlights: [], crossSection: "" },
  };

  const result = await enrich([item1], health, previous);
  assert.equal(item1.summaryZh, "Copper prices climb on supply disruption");
  assert.equal(result.ai.enabled, false);
});
