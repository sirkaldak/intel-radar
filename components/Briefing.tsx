import {
  ArrowUpRight,
  ChevronDown,
  Crosshair,
  Radio,
  Radar as RadarIcon,
} from "lucide-react";
import { articleUrl, endChineseSentence } from "@/lib/briefing";
import type { IntelSnapshot, MajorEvent } from "@/lib/types";

function EventCard({ event }: { event: MajorEvent }) {
  const href = articleUrl(event.url);
  let lead = event.headline.trim();
  if (event.takeaway) {
    if (/\p{Script=Han}/u.test(lead)) lead = endChineseSentence(lead);
    else lead += /[.!?…]$/.test(lead) ? " " : ". ";
  }
  const content = (
    <>
      <div className="event-meta">
        <span className={`source-badge event-domain section-${event.section}`}>{event.label}</span>
        {event.sourceName && <span className="event-source">{event.sourceName}</span>}
        {href && <ArrowUpRight size={14} aria-hidden="true" />}
      </div>
      <p className="event-copy" title={lead + event.takeaway}>
        {lead}<strong className="brief-emphasis">{event.takeaway}</strong>
      </p>
    </>
  );
  return href
    ? <a className="major-event" href={href} target="_blank" rel="noopener noreferrer">{content}</a>
    : <div className="major-event">{content}</div>;
}

export function Briefing({
  snapshot,
  hits,
  collapsed,
  toggle,
  showHits,
}: {
  snapshot: IntelSnapshot;
  hits: number;
  collapsed: boolean;
  toggle: () => void;
  showHits: () => void;
}) {
  const { overview, crossSection, majorEvents = [], highlights } = snapshot.dailySynthesis;
  const events = majorEvents.filter((event, index) =>
    majorEvents.findIndex((other) => other.section === event.section) === index).slice(0, 7);
  return (
    <section
      className={`briefing${collapsed ? " collapsed" : ""}`}
      aria-label="今日重大事件速览"
    >
      {!collapsed && (
        <div className="radar-art" aria-hidden="true">
          <div className="radar-screen">
            <i className="radar-axis axis-x" />
            <i className="radar-axis axis-y" />
            <i className="scope-ring ring-a" />
            <i className="scope-ring ring-b" />
            <i className="scope-ring ring-c" />
            <i className="scope-ring ring-d" />
            <i className="scope-sweep" />
            <i className="blip blip-1" />
            <i className="blip blip-2" />
            <i className="blip blip-3" />
            <i className="blip blip-4" />
            <i className="scope-center" />
          </div>
        </div>
      )}
      <div className="brief-head">
        <button
          className="brief-toggle"
          type="button"
          aria-expanded={!collapsed}
          aria-controls="brief-body"
          onClick={toggle}
        >
          <span className="brief-icon">
            <Radio size={17} />
          </span>
          <h2>今日重大事件速览</h2>
          <span className="brief-en" lang="en">AI EXECUTIVE BRIEF</span>
          <ChevronDown className="brief-chevron" size={14} />
        </button>
        <button
          className="hit-counter"
          onClick={showHits}
          title="查看关键词命中的情报"
        >
          <Crosshair size={12} />
          <span>雷达命中</span> <b>{hits}</b>
        </button>
      </div>
      {!collapsed && (
        <div className="brief-body" id="brief-body">
          <p>{overview || crossSection || "当前快照尚无全局总览。"}</p>
          {events.length > 0 ? (
            <div className="major-events-grid">
              {events.map((event) => <EventCard key={event.section} event={event} />)}
            </div>
          ) : highlights.length > 0 && (
            <ol className="headlines">
              {highlights.slice(0, 3).map((headline, index) => {
                const item = snapshot.items.find((item) => item.summaryZh === headline || item.title === headline);
                const href = articleUrl(item?.url);
                return (
                  <li key={`${index}-${headline}`}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <p title={headline}>{href
                      ? <a href={href} target="_blank" rel="noopener noreferrer">{headline} ↗</a>
                      : headline}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <RadarIcon size={25} strokeWidth={1.7} />
    </span>
  );
}
