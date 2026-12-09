import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { sectionIds, sections, type SectionId } from "../config/sources";
import { articleUrl } from "../lib/briefing";
import { applyExecutiveSelection, executiveBrief, sectionCandidates, sourceEvent } from "../lib/major-events";
import type { IntelItem, IntelSnapshot } from "../lib/types";
import { enrich } from "../scripts/lib/llm";

function item(section: SectionId, id: string, importance = 3, publishedAt = "2026-12-08T03:00:00Z"): IntelItem {
  return {
    id, section, sourceId: section, sourceName: "来源 " + id, url: "https://publisher.test/" + id,
    title: "原文 " + id, summaryZh: "事实 " + id, businessNote: "背景 " + id, publishedAt,
    lang: "zh", importance, tags: [], topicTags: [], isMajorNewspaper: false, paywalled: false, aiEnriched: false,
  };
}

const edition = new Date("2026-12-08T08:00:00Z");
const items = sectionIds.map((section) => item(section, section));

test("per-domain selection uses Beijing publication day, then importance and newest timestamp", () => {
  const rows = [
    item("tech", "yesterday", 5, "2026-12-07T15:59:59Z"),
    item("tech", "high", 4, "2026-12-07T16:00:00Z"),
    item("tech", "high-newer", 4), item("tech", "low", 2), item("papers", "undated", 2, ""),
  ];
  assert.deepEqual(sectionCandidates(rows, 1, edition).map(({ id }) => id), ["high-newer", "undated"]);
  assert.deepEqual(sectionCandidates(rows, 5, edition).map(({ id }) => id), ["high-newer", "high", "low", "undated"]);
});

test("zero-key statistics cover every available domain once and preserve the legacy fields", async (t) => {
  const env = process.env;
  process.env = { ...env, LLM_API_KEY: "", GEMINI_API_KEY: "" };
  t.after(() => { process.env = env; });
  const previous: IntelSnapshot = {
    version: 1, items: [], updatedAt: edition.toISOString(), sourceHealth: [],
    ai: { enabled: false, provider: "", model: "" }, dailySynthesis: { highlights: [], crossSection: "" },
  };
  const rows = [item("tech", "another-tech-story", 5), ...items];
  const { dailySynthesis } = await enrich(rows, [], previous);
  const events = dailySynthesis.majorEvents!;
  assert.deepEqual(events.map((event) => event.section), sectionIds);
  assert.equal(events.find((e) => e.section === "tech")?.url, rows[0].url);
  assert.equal(events.find((e) => e.section === "trade")?.label, sections.trade);
  assert.equal(events.at(-1)?.label, "反茧房盲盒");
  assert.match(dailySynthesis.overview!, /8 条情报/);
  assert.equal(dailySynthesis.crossSection, dailySynthesis.overview);
  assert.deepEqual(dailySynthesis.highlights, events.slice(0, 3).map((e) => e.headline));
  const empty = await enrich([], [], previous);
  assert.deepEqual(empty.dailySynthesis.majorEvents, []);
  assert.deepEqual(empty.dailySynthesis.highlights, []);
});

test("model IDs bind to publisher metadata; missing, duplicate and fabricated picks cannot replace other domains", () => {
  const alternative = item("trade", "alternate-trade");
  const candidates = [...items, alternative, item("trade", "second-trade")];
  const fallback = executiveBrief("统计总览。", items.map((row) => sourceEvent(row)));
  const headline = "航运公司公布新一季航线安排，多家货主开始调整原有订舱计划。";
  const takeaway = "运价合同的交付条款仍需逐项核对，临时增加舱位未必能缩短提货时间。";
  const row = { id: alternative.id, headline, takeaway, url: "https://invented.test/", sourceName: "伪造来源", label: "伪造", section: "tech" };
  const result = applyExecutiveSelection({
    overview: "x",
    majorEvents: [null, { ...row, id: "unknown" }, { ...row, headline: "x" }, row,
      { ...row, id: "second-trade" }, { ...row, id: "business", takeaway: "太长".repeat(80) }],
  }, candidates, fallback);
  assert.deepEqual(result.majorEvents?.map((e) => e.section), sectionIds);
  assert.deepEqual(result.majorEvents?.[1], sourceEvent(alternative, headline, takeaway));
  assert.deepEqual(result.majorEvents?.[2], fallback.majorEvents?.[2]);
  assert.equal(result.overview, fallback.overview);
  assert.equal(result.highlights[1], headline);
  for (const url of ["javascript:alert(1)", "//other.test", "https://", "http://invalid host", undefined]) {
    assert.equal(articleUrl(url), undefined);
  }
  assert.equal(articleUrl("https://publisher.test/a?doc=1#part"), "https://publisher.test/a?doc=1#part");
});

test("legacy live edition loads matching copy read-only; archives and corrected articles keep their own text", async (t) => {
  const originalDirectory = process.cwd();
  const fixture = await mkdtemp(path.join(tmpdir(), "intel-executive-test-"));
  t.after(async () => {
    process.chdir(originalDirectory);
    await rm(fixture, { recursive: true, force: true });
  });
  const article = item("papers", "paper");
  const snapshot: IntelSnapshot = {
    version: 1, updatedAt: edition.toISOString(), items: [article], sourceHealth: [],
    ai: { enabled: false, provider: "", model: "" }, dailySynthesis: { crossSection: "历史概览。", highlights: ["旧版要点"] },
  };
  const disk = JSON.stringify(snapshot);
  const event = {
    id: article.id, headline: "研究团队公布电池循环测试结果，为后续模组试验提供比较依据。",
    takeaway: "单体电芯数据仍需在完整模组中复核，研究尚未给出大规模量产时间。",
  };
  const evidence = [[article.id, article.title, article.excerpt]];
  const tempData = path.join(fixture, "data");
  const tempLatest = path.join(tempData, "latest.json");
  await mkdir(path.join(tempData, "archive"), { recursive: true });
  await writeFile(tempLatest, disk);
  await writeFile(path.join(tempData, "archive", "2026-12-08.json"), disk);
  await writeFile(path.join(tempData, "executive-brief.json"), JSON.stringify({
    editionDate: "2026-12-08", sourceDigest: createHash("sha256").update(JSON.stringify(evidence)).digest("hex"),
    majorEvents: [event],
  }));
  process.chdir(fixture);
  const { readSnapshot } = await import("../lib/snapshots");
  process.chdir(originalDirectory);
  assert.equal((await readSnapshot()).dailySynthesis.majorEvents?.[0].headline, event.headline);
  assert.equal(await readFile(tempLatest, "utf8"), disk);
  assert.deepEqual((await readSnapshot("2026-12-08")).dailySynthesis, snapshot.dailySynthesis);
  article.excerpt = "出版方更正了论文数据。";
  await writeFile(tempLatest, JSON.stringify(snapshot));
  assert.equal((await readSnapshot()).dailySynthesis.majorEvents?.[0].headline, article.summaryZh);
});
