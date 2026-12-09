import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { sources } from "../config/sources";
import { applyExecutiveSelection, executiveBrief, sectionCandidates, sourceEvent } from "./major-events";
import type { IntelSnapshot } from "./types";

const dataDirectory = path.join(process.cwd(), "data");
const archives = path.join(dataDirectory, "archive");

export function validArchiveDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

function emptySnapshot(): IntelSnapshot {
  return {
    version: 1,
    updatedAt: "",
    items: [],
    ai: { enabled: false, provider: "", model: "" },
    isSeed: true,
    dailySynthesis: { highlights: [], crossSection: "首次同步后，这里将汇集七个板块的最新信号。" },
    sourceHealth: sources.map((source) => ({
      sourceId: source.id, name: source.name, section: source.section,
      status: source.enabled ? "pending" : "disabled", count: 0, latencyMs: 0,
    })),
  };
}

async function readCurrentBrief(snapshot: IntelSnapshot, edition: Date) {
  const leads = sectionCandidates(snapshot.items, 1, edition);
  const fallback = executiveBrief(snapshot.dailySynthesis.overview || snapshot.dailySynthesis.crossSection,
    leads.map((item) => sourceEvent(item)));
  // Upgrade a legacy live edition in memory. Use the companion only while its cited evidence still matches.
  try {
    const brief = JSON.parse(await readFile(path.join(dataDirectory, "executive-brief.json"), "utf8"));
    const date = edition.toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
    if (brief?.editionDate !== date || !Array.isArray(brief.majorEvents)) return fallback;
    const byId = new Map(snapshot.items.map((item) => [item.id, item]));
    const evidence = brief.majorEvents.map((row: { id?: string } | null) => {
      const item = row?.id && byId.get(row.id);
      return item ? [item.id, item.title, item.excerpt] : null;
    });
    const digest = createHash("sha256").update(JSON.stringify(evidence)).digest("hex");
    return digest === brief.sourceDigest ? applyExecutiveSelection(brief, snapshot.items, fallback) : fallback;
  } catch {
    // An unreadable optional companion must not hide a usable snapshot.
    return fallback;
  }
}

export async function readSnapshot(date = "latest"): Promise<IntelSnapshot> {
  if (date !== "latest" && !validArchiveDate(date)) throw new Error("无效的归档日期");
  const file = date === "latest" ? path.join(dataDirectory, "latest.json") : path.join(archives, date + ".json");
  try {
    const snapshot = JSON.parse(await readFile(file, "utf8")) as IntelSnapshot;
    if (date === "latest" && !snapshot.dailySynthesis.majorEvents && snapshot.items.length) {
      const timestamp = Date.parse(snapshot.updatedAt);
      if (Number.isFinite(timestamp)) snapshot.dailySynthesis = await readCurrentBrief(snapshot, new Date(timestamp));
    }
    return snapshot;
  } catch (error) {
    if (date === "latest" && isMissing(error)) return emptySnapshot();
    throw error;
  }
}

async function datesOnDisk(): Promise<string[]> {
  try {
    return (await readdir(archives))
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -5))
      .filter(validArchiveDate)
      .sort().reverse();
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

export async function readArchiveDates(): Promise<string[]> {
  try {
    const dates: unknown = JSON.parse(await readFile(path.join(dataDirectory, "index.json"), "utf8"));
    if (!Array.isArray(dates)) return datesOnDisk();
    return [...new Set<string>(dates.filter((value) => typeof value === "string" && validArchiveDate(value)))].sort().reverse();
  } catch (error) {
    if (isMissing(error) || error instanceof SyntaxError) return datesOnDisk();
    throw error;
  }
}

async function atomicJson(file: string, data: unknown) {
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch((error) => { if (!isMissing(error)) throw error; });
  }
}

export async function persistSnapshot(snapshot: IntelSnapshot): Promise<void> {
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date(snapshot.updatedAt));
  await mkdir(archives, { recursive: true });
  // Publish complete files in dependency order. The next run also repairs a
  // stale date index if a previous process stopped between the atomic renames.
  await atomicJson(path.join(archives, date + ".json"), snapshot);
  await atomicJson(path.join(dataDirectory, "index.json"), await datesOnDisk());
  await atomicJson(path.join(dataDirectory, "latest.json"), snapshot);
}
