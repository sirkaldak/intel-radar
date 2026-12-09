import {
  ArrowUpRight,
  Bookmark,
  Check,
  LockKeyhole,
  Radar,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { IntelItem } from "@/lib/types";
import { endChineseSentence, excerptPreview } from "@/lib/briefing";
import { fullTime, relativeTime } from "./terminal-data";

export function FeedRow({
  item,
  hits,
  saved,
  editing,
  note,
  now,
  open,
  close,
  changeNote,
  remove,
}: {
  item: IntelItem;
  hits: string[];
  saved: boolean;
  editing: boolean;
  note: string;
  now: number;
  open: () => void;
  close: () => void;
  changeNote: (note: string) => void;
  remove: () => void;
}) {
  const headline = item.summaryZh.trim() || item.title;
  const showOriginal = headline !== item.title.trim();
  const editorial = item.aiEnriched || showOriginal;
  // Older raw snapshots often have only the first sentence in businessNote.
  const context = item.businessNote.trim();
  const lead = editorial && context ? endChineseSentence(headline) : headline;
  const rawPreview = !editorial && item.excerpt?.trim().startsWith(context)
    ? excerptPreview(item.excerpt)
    : context;
  const safeUrl = /^https?:\/\//i.test(item.url) ? item.url : undefined;
  return (
    <article className={`feed-row${editing ? " editing" : ""}`}>
      <div className="feed-grid row-main">
        <div className="source-cell">
          <span
            className={`source-badge section-${item.section}`}
            title={item.sourceName}
          >
            <i />
            {item.sourceName}
          </span>
        </div>
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="story-link"
          title={editorial ? lead + context : item.title}
        >
          <p className={editorial ? "brief-paragraph" : "brief-paragraph raw-headline"}>
            {hits.length > 0 && (
              <span
                className="story-flag radar-flag"
                title={`命中关键词：${hits.join("、")}`}
              >
                <Radar size={11} />
                雷达
              </span>
            )}
            {item.importance >= 4 && (
              <span
                className="story-flag priority-flag"
                title={`重要度 ${item.importance}/5`}
              >
                <Star size={10} fill="currentColor" />
                重点
              </span>
            )}
            {item.paywalled && (
              <span
                className="paywall"
                title="来源可能需要订阅"
                aria-label="可能需要订阅"
              >
                <LockKeyhole size={10} />
              </span>
            )}
            {editorial ? (
              <>
                {lead}
                {context && <strong className="brief-emphasis">{context}</strong>}
              </>
            ) : (
              <strong>{item.title}</strong>
            )}
          </p>
          {showOriginal && <span className="original-title" title={item.title}>原文：{item.title}</span>}
          {!editorial && rawPreview && <p className="raw-excerpt">{rawPreview}</p>}
        </a>
        <time
          className="row-time"
          dateTime={item.publishedAt || undefined}
          title={fullTime(item.publishedAt)}
        >
          {relativeTime(item.publishedAt, now)}
        </time>
        <div className="row-actions">
          <button
            className={`row-icon${saved ? " marked" : ""}`}
            aria-expanded={editing}
            aria-label={`${saved ? "打开收藏笔记" : "收藏并添加笔记"}：${headline}`}
            title={saved ? "收藏笔记" : "收藏并记笔记"}
            onClick={open}
          >
            <Bookmark size={15} fill={saved ? "currentColor" : "none"} />
          </button>
          <a
            className="row-icon external"
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`打开原文：${headline}`}
            title="打开原文"
          >
            <ArrowUpRight size={16} />
          </a>
        </div>
      </div>
      {editing && (
        <div className="note-editor">
          <div className="note-title">
            <label htmlFor={`note-${item.id}`}>
              <Bookmark size={13} />
              商业洞察笔记
            </label>
            <button
              type="button"
              className="icon-btn"
              onClick={close}
              aria-label="收起笔记"
            >
              <X size={14} />
            </button>
          </div>
          {item.businessNote && <p>{item.businessNote}</p>}
          <textarea
            id={`note-${item.id}`}
            value={note}
            autoFocus
            onChange={(event) => changeNote(event.target.value)}
            placeholder="记下这条情报对业务的启发…"
            rows={2}
          />
          <div className="note-foot">
            <span>
              <Check size={12} />
              保存在此浏览器
            </span>
            <button type="button" onClick={remove}>
              <Trash2 size={12} />
              移除收藏
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
