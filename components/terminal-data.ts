import {
  Atom,
  Banknote,
  BookOpen,
  Boxes,
  Building2,
  Compass,
  Dna,
  Landmark,
  Newspaper,
  Radar,
  Bookmark,
  Layers3,
} from "lucide-react";
import type { SectionId } from "@/config/sources";
import type { IntelItem } from "@/lib/types";

export const sections = [
  { id: "policy", label: "政策与监管", icon: Landmark },
  { id: "trade", label: "贸易与供应链", icon: Boxes },
  { id: "business", label: "商业与产业", icon: Building2 },
  { id: "investing", label: "资本与投资", icon: Banknote },
  { id: "tech", label: "前沿科技", icon: Atom },
  { id: "papers", label: "顶尖论文", icon: BookOpen },
  { id: "blindspot", label: "反茧房盲盒", icon: Compass },
] satisfies { id: SectionId; label: string; icon: typeof Landmark }[];

export const shortcuts = [
  { id: "newspapers", label: "全球大报速览", icon: Newspaper },
  { id: "synbio", label: "合成生物与原料", icon: Dna },
  { id: "radar", label: "命中雷达", icon: Radar },
  { id: "saved", label: "我的收藏", icon: Bookmark },
] as const;

export const overview = {
  id: "all",
  label: "情报总览",
  icon: Layers3,
} as const;
export type View = SectionId | (typeof shortcuts)[number]["id"] | "all";
export type SavedItems = Record<string, { item: IntelItem; note: string }>;
export const defaultKeywords = [
  "合成生物",
  "氨基酸",
  "反倾销",
  "关税",
  "中东",
  "并购",
  "胶原蛋白",
  "麦角硫因",
];
export const storagePrefix = "intel-radar.v1.";

export function readPreference<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(storagePrefix + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writePreference(key: string, value: unknown) {
  try {
    localStorage.setItem(storagePrefix + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const searchableText = (item: IntelItem) =>
  [
    item.title,
    item.summaryZh,
    item.sourceName,
    item.businessNote,
    ...item.tags,
    ...item.topicTags,
  ]
    .join(" ")
    .toLowerCase();
export const radarTerms = (text: string, words: string[]) =>
  words.filter((word) => text.includes(word.toLowerCase()));
export const isSynbio = (text: string) =>
  /synbio|synthetic biology|amino[ -]?acid|合成生物|氨基酸|生物制造|胶原蛋白|麦角硫因/i.test(
    text,
  );
export const isAi = (item: IntelItem) =>
  item.subGroup === "ai" ||
  item.topicTags.some((tag) =>
    /^(ai|artificial intelligence|cs\.ai|人工智能)$/i.test(tag),
  );

const beijingDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const beijingTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
export const fullTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "时间未知"
    : `${beijingDate.format(date)} ${beijingTime.format(date)}`;
};
export function relativeTime(value: string, now: number) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)} 天前`;
  return beijingDate.format(date).slice(5);
}
