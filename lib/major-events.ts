import { sectionIds, sections, type SectionId } from "../config/sources";
import { articleUrl, endChineseSentence } from "./briefing";
import type { DailySynthesis, IntelItem, MajorEvent } from "./types";

const beijingDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });

export function sectionCandidates(items: IntelItem[], perSection: number, edition: Date): IntelItem[] {
  const day = beijingDay.format(edition);
  return sectionIds.flatMap((section) => {
    const group = items.filter((item) => item.section === section);
    const today = group.filter((item) => {
      const date = Date.parse(item.publishedAt);
      return Number.isFinite(date) && beijingDay.format(date) === day;
    });
    return (today.length ? today : group)
      .sort((a, b) => b.importance - a.importance || b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id))
      .slice(0, perSection);
  });
}

export function sourceEvent(
  item: IntelItem, headline = item.summaryZh || item.title, takeaway = item.businessNote,
): MajorEvent {
  return {
    section: item.section,
    label: sections[item.section].split(" · ")[0],
    headline, takeaway, url: articleUrl(item.url), sourceName: item.sourceName,
  };
}

export function executiveBrief(overview: string, majorEvents: MajorEvent[]): DailySynthesis {
  return {
    overview, majorEvents, crossSection: overview,
    highlights: majorEvents.slice(0, 3).map((event) => event.headline),
  };
}

function eventText(value: unknown, min: number, max: number): string {
  if (typeof value !== "string" || !/\p{Script=Han}/u.test(value)) return "";
  const text = endChineseSentence(value.replace(/\*\*/g, "").replace(/\s+/gu, " ").trim());
  const length = Array.from(text).length;
  return length >= min && length <= max ? text : "";
}

/** Editorial copy may choose a candidate, but the feed always supplies its identity and link. */
export function applyExecutiveSelection(response: Record<string, unknown>, candidates: IntelItem[], fallback: DailySynthesis) {
  const byId = new Map(candidates.map((item) => [item.id, item]));
  const selected = new Map<SectionId, MajorEvent>();
  for (const row of Array.isArray(response.majorEvents) ? response.majorEvents : []) {
    if (!row || typeof row !== "object") continue;
    const item = byId.get(row.id);
    if (!item || selected.has(item.section)) continue;
    const headline = eventText(row.headline, 25, 45);
    const takeaway = eventText(row.takeaway, 25, 55);
    if (headline && takeaway) selected.set(item.section, sourceEvent(item, headline, takeaway));
  }
  if (!selected.size) return fallback;
  const overview = eventText(response.overview, 80, 130) || fallback.overview || fallback.crossSection;
  const events = (fallback.majorEvents ?? []).map((event) => selected.get(event.section) ?? event);
  return executiveBrief(overview, events);
}
