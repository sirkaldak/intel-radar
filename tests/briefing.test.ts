import assert from "node:assert/strict";
import test from "node:test";
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from "undici";
import type { IntelSource } from "../config/sources";
import { endChineseSentence } from "../lib/briefing";
import type { IntelSnapshot, SourceHealth } from "../lib/types";
import { enrich } from "../scripts/lib/llm";
import { rawItem } from "../scripts/lib/refresh";

const source: IntelSource = {
  id: "journal", name: "Nature Energy", section: "papers", kind: "rss",
  url: "https://journal.test/feed", website: "https://journal.test", lang: "en", enabled: true,
};
const story = {
  title: "New storage cell completes 1,200 laboratory cycles",
  url: "https://journal.test/storage", publishedAt: "2025-12-01T10:00:00Z",
  excerpt: "The cell completed 1,200 cycles. The lab has yet to test a full-size module.",
};
const health: SourceHealth[] = [{
  sourceId: source.id, name: source.name, section: source.section, status: "ok", count: 1, latencyMs: 1,
}];

test("raw preview includes multiple sentences, caps at 240 code points and keeps the original model input", () => {
  assert.equal(rawItem(story, source).businessNote, story.excerpt);
  const excerpt = story.excerpt + "🔋".repeat(240);
  const result = rawItem({ ...story, excerpt }, source);
  assert.equal(result.businessNote, Array.from(excerpt).slice(0, 239).join("") + "…");
  assert.equal(result.excerpt, excerpt);
  assert.equal(result.aiEnriched, false);
  assert.equal(rawItem({ ...story, excerpt: "" }, source).businessNote, "");
});

test("inline sentence boundaries preserve decimals and existing Chinese punctuation", () => {
  assert.equal(endChineseSentence("试验持续了3.5年."), "试验持续了3.5年。");
  assert.equal(endChineseSentence("何时商用？"), "何时商用？");
  assert.equal(endChineseSentence("期限尚未公布"), "期限尚未公布。");
});

test("provider presets send source attribution, repair overlong output and replace legacy summaries", async (t) => {
  const env = process.env;
  const dispatcher = getGlobalDispatcher();
  const agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
  process.env = { ...env, LLM_API_KEY: "fixture", LLM_BASE_URL: "", LLM_MODEL: "", NO_PROXY: "*" };
  t.after(async () => {
    process.env = env;
    setGlobalDispatcher(dispatcher);
    await agent.close();
  });

  const lead = "Nature Energy发表研究，新型储能电芯在实验室完成1200次循环测试，结果给出了这一设计在受控条件下的寿命数据";
  const note = "这组数据来自单体电芯，研究团队尚未验证完整模组的表现，储能设备制造商仍缺少推算商业化时间所需的放大试验结果。";
  const completion = (content: unknown) => ({ choices: [{ message: { content: JSON.stringify(content) } }] });
  for (const [provider, base, path, model] of [
    ["deepseek", "https://api.deepseek.com", "/chat/completions", "deepseek-chat"],
    ["gemini", "https://generativelanguage.googleapis.com", "/v1beta/openai/chat/completions", "gemini-2.5-flash"],
    ["openai", "https://api.openai.com", "/v1/chat/completions", "gpt-4.1-mini"],
  ]) {
    process.env.LLM_PROVIDER = provider;
    const item = rawItem(story, source);
    const previous: IntelSnapshot = {
      version: 1, updatedAt: story.publishedAt, sourceHealth: health, ai: { enabled: true, provider, model },
      items: [{ ...item, aiEnriched: true, summaryZh: "旧版短摘要。" }],
      dailySynthesis: { highlights: [], crossSection: "" },
    };
    const endpoint = agent.get(base);
    const request = { path, method: "POST" };
    const row = { id: item.id, summaryZh: lead, businessNote: note, importance: 4, tags: ["储能"] };
    endpoint.intercept(request).reply(200, completion({
      items: [{ ...row, summaryZh: "长".repeat(121) }],
    }));
    endpoint.intercept(request).reply(200, ({ body }) => {
      const payload = JSON.parse(String(body));
      assert.equal(payload.model, model);
      assert.deepEqual(JSON.parse(payload.messages[1].content), [{
        id: item.id, sourceName: source.name, title: story.title, section: source.section, excerpt: story.excerpt,
      }]);
      return completion({ items: [row] });
    });
    const overview = "本期研究提供了储能电芯在受控条件下的循环寿命数据，给后续模组试验留下了比较基准。单体测量尚不足以说明整套设备的使用寿命，设备制造商判断商业化进度还需要放大试验的数据。";
    const headline = "研究团队完成储能电芯循环测试，公布实验室条件下的寿命数据。";
    const takeaway = "完整模组仍待验证，设备厂商目前缺少评估放大生产时间所需的证据。";
    const synthesis = completion({ overview, majorEvents: [{ id: item.id, headline, takeaway }] });
    endpoint.intercept(request).reply(200, synthesis).times(2);
    const result = await enrich([item], health, previous);
    assert.deepEqual(result.ai, { enabled: true, provider, model });
    assert.equal(item.summaryZh, lead + "。");
    assert.equal(item.businessNote, note);
    assert.equal(item.briefingVersion, 2);
    assert.equal(result.dailySynthesis.overview, overview);
    assert.equal(result.dailySynthesis.crossSection, overview);
    assert.deepEqual(result.dailySynthesis.highlights, [headline]);
    assert.deepEqual(result.dailySynthesis.majorEvents, [{
      section: "papers", label: "顶尖论文", headline, takeaway, url: story.url, sourceName: source.name,
    }]);
    const cached = rawItem(story, source);
    await enrich([cached], health, { ...previous, items: [item] });
    assert.deepEqual(cached, item);
  }
  agent.assertNoPendingInterceptors();
});
