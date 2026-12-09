import { createHash } from "node:crypto";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { sectionIds, sections, sources, type IntelSource } from "../../config/sources";
import { excerptPreview } from "../../lib/briefing";
import { persistSnapshot, readSnapshot } from "../../lib/snapshots";
import type { IntelItem, IntelSnapshot } from "../../lib/types";
import { collectSource, mapLimit } from "./fetcher";
import { enrich } from "./llm";
import { normalizedTitle, type RawStory } from "./parse";

export function rawItem(story: RawStory, source: IntelSource): IntelItem {
  const newsworthy = /反倾销|加征关税|获批|批准上市|收购|并购|降息|量产|phase (?:3|iii)|tariffs?|approv(?:al|es)|acqui(?:sition|res)|rate cut|antidumping/i.test(story.title);
  return {
    ...story,
    id: createHash("sha256").update(story.url).digest("hex").slice(0, 24),
    sourceId: source.id, sourceName: source.name, section: source.section, subGroup: source.subGroup,
    lang: source.lang, topicTags: source.topicTags ?? [],
    isMajorNewspaper: !!source.isMajorNewspaper, paywalled: !!source.paywalled,
    summaryZh: story.title, businessNote: excerptPreview(story.excerpt), importance: newsworthy ? 4 : 3,
    tags: [sections[source.section]], aiEnriched: false,
  };
}

function digest(items: IntelItem[], freshSources: Set<string>) {
  const urls = new Set<string>();
  const titles = new Set<string>();
  const selected: IntelItem[] = [];
  // Give freshly observed records priority over retained copies of the same story.
  const sorted = [...items].sort((a, b) =>
    Number(freshSources.has(b.sourceId)) - Number(freshSources.has(a.sourceId)) || b.publishedAt.localeCompare(a.publishedAt));
  const unique = sorted.filter((item) => {
    const title = normalizedTitle(item.title);
    if (urls.has(item.url) || titles.has(title)) return false;
    urls.add(item.url);
    titles.add(title);
    return true;
  });
  for (const section of sectionIds) {
    const bySource = new Map<string, IntelItem[]>();
    for (const item of unique.filter((item) => item.section === section)) {
      const group = bySource.get(item.sourceId);
      if (group) group.push(item);
      else bySource.set(item.sourceId, [item]);
    }
    const rows: IntelItem[] = [];
    for (let rank = 0; rank < 8 && rows.length < 50; rank++) {
      const round = [...bySource.values()].flatMap((group) => group[rank] ? [group[rank]] : []);
      rows.push(...round.slice(0, 50 - rows.length));
    }
    selected.push(...rows);
  }
  return selected.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

const dataDirectory = path.join(process.cwd(), "data");
const lock = path.join(dataDirectory, ".refresh.lock");
const busy = () => Object.assign(new Error("另一个采集任务正在运行"), { code: "ELOCKED" });

async function acquireLock(): Promise<void> {
  await mkdir(dataDirectory, { recursive: true });
  const claim = () => writeFile(lock, String(process.pid), { flag: "wx" });
  try { await claim(); return; } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  // A killed CLI cannot release its lock. Only one contender may reclaim it.
  const owner = await readFile(lock, "utf8").catch(() => "");
  const pid = Number(owner);
  if (Number.isSafeInteger(pid) && pid > 0) {
    try { process.kill(pid, 0); throw busy(); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw busy();
    }
  } else if (Date.now() - (await stat(lock)).mtimeMs < 60_000) throw busy();
  const recovery = lock + ".recover";
  try { await writeFile(recovery, String(process.pid), { flag: "wx" }); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw busy();
    throw error;
  }
  try {
    if (await readFile(lock, "utf8") !== owner) throw busy();
    await unlink(lock);
    try { await claim(); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") throw busy();
      throw error;
    }
  } finally { await unlink(recovery); }
}

export async function collectSnapshot(): Promise<IntelSnapshot> {
  await acquireLock();
  try {
    const previous = await readSnapshot();
    const results = await mapLimit(sources, 10, collectSource);
    const sourceHealth = results.map((result) => result.health);
    const live = new Set(sourceHealth.filter((h) => h.status === "ok").map((h) => h.sourceId));
    const failed = new Set(sourceHealth.filter((h) => h.status === "failed").map((h) => h.sourceId));
    const fresh = results.flatMap((result, index) => result.stories.map((story) => rawItem(story, sources[index])));
    const retained = previous.isSeed && live.size ? [] : previous.items.filter((item) => failed.has(item.sourceId));
    const unchanged = !live.size && retained.length > 0 && retained.length === previous.items.length;
    const items = unchanged ? retained : digest([...fresh, ...retained], live);
    for (const h of sourceHealth) {
      if (h.status === "failed") h.retained = items.filter((item) => item.sourceId === h.sourceId).length;
    }
    let report: Pick<IntelSnapshot, "ai" | "dailySynthesis">;
    if (unchanged) {
      const outageNote = previous.isSeed ? "本轮未取得新条目，展示初始选读。" : "本轮未取得新条目，保留上次简报。";
      const previousOverview = previous.dailySynthesis.overview || previous.dailySynthesis.crossSection;
      const overview = previousOverview.startsWith(outageNote) ? previousOverview : outageNote + previousOverview;
      report = {
        ai: previous.ai,
        dailySynthesis: {
          ...previous.dailySynthesis,
          crossSection: overview,
          overview,
        },
      };
    } else {
      report = await enrich(items, sourceHealth, previous);
    }
    const updatedAt = new Date().toISOString();
    const snapshot: IntelSnapshot = {
      version: 1, updatedAt, ...report, items, sourceHealth,
      lastSuccessfulAt: live.size ? updatedAt : previous.lastSuccessfulAt || (previous.isSeed ? undefined : previous.updatedAt),
      ...(previous.isSeed && !live.size ? { isSeed: true } : {}),
    };
    await persistSnapshot(snapshot);
    console.info("Intel Radar: " + live.size + "/" + sourceHealth.length + " sources succeeded, " + items.length + " items saved.");
    return snapshot;
  } finally {
    await unlink(lock);
  }
}
