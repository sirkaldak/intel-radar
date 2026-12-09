import type { SectionId, TechSubGroup } from "../config/sources";

export interface IntelItem {
  id: string;
  sourceId: string;
  sourceName: string;
  section: SectionId;
  subGroup?: TechSubGroup;
  lang: "zh" | "en";
  url: string;
  title: string;
  excerpt?: string;
  /** Empty when the publisher supplies no reliable timestamp. */
  publishedAt: string;
  summaryZh: string;
  businessNote: string;
  importance: number;
  tags: string[];
  topicTags: string[];
  isMajorNewspaper: boolean;
  paywalled: boolean;
  aiEnriched: boolean;
  /** Present on two-sentence editorial briefs generated with the current prompt. */
  briefingVersion?: 2;
}

export interface SourceHealth {
  sourceId: string;
  name: string;
  section: SectionId;
  status: "ok" | "failed" | "pending" | "disabled";
  count: number;
  latencyMs: number;
  error?: string;
  endpoint?: string;
  retained?: number;
}

export interface MajorEvent {
  section: SectionId;
  label: string;
  headline: string;
  takeaway: string;
  url?: string;
  sourceName?: string;
}

export interface DailySynthesis {
  highlights: string[];
  crossSection: string;
  overview?: string;
  majorEvents?: MajorEvent[];
}

export interface IntelSnapshot {
  version: 1;
  updatedAt: string;
  /** Last run to receive fresh publisher records. updatedAt is the latest attempt. */
  lastSuccessfulAt?: string;
  ai: { enabled: boolean; provider: string; model: string };
  items: IntelItem[];
  sourceHealth: SourceHealth[];
  dailySynthesis: DailySynthesis;
  isSeed?: boolean;
}
