"use client";

import {
  Activity,
  ArrowDownWideNarrow,
  ArrowRight,
  AudioLines,
  Bookmark,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  FileSearch,
  List,
  ListFilter,
  Menu,
  Moon,
  PanelLeft,
  Radio,
  Radar,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Star,
  Sun,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TechSubGroup } from "@/config/sources";
import type { IntelItem, IntelSnapshot } from "@/lib/types";
import { BrandMark, Briefing } from "./Briefing";
import { FeedRow } from "./FeedRow";
import { AiSetupDialog, Dialog, HealthDialog, RadarDialog } from "./Inspector";
import {
  defaultKeywords,
  fullTime,
  isAi,
  isSynbio,
  overview,
  radarTerms,
  readPreference,
  searchableText,
  sections,
  shortcuts,
  writePreference,
  type SavedItems,
  type View,
} from "./terminal-data";

const techGroups = [
  { value: "all", name: "全部" },
  { value: "bio", name: "生物制造" },
  { value: "hardtech", name: "能源与硬科技" },
  { value: "ai", name: "AI" },
] as const;
type Modal = "health" | "keywords" | "nav" | "ai" | null;

function SideNav({
  view,
  select,
  counts,
  words,
  manage,
}: {
  view: View;
  select: (view: View) => void;
  counts: Record<View, number>;
  words: string[];
  manage: () => void;
}) {
  return (
    <>
      <nav aria-label="情报频道" className="sidebar-nav">
        <div className="nav-group-heading">
          <span>情报频道</span>
          <PanelLeft size={13} />
        </div>
        <button
          type="button"
          aria-label={`全部情报，${counts.all} 条`}
          aria-current={view === "all" ? "page" : undefined}
          className={`nav-link${view === "all" ? " selected" : ""}`}
          onClick={() => select("all")}
        >
          <overview.icon size={17} />
          <span>全部情报</span>
          <b>{counts.all}</b>
        </button>
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            className={`nav-link${view === id ? " selected" : ""}`}
            onClick={() => select(id)}
          >
            <Icon size={17} />
            <span>{label}</span>
            <b>{counts[id]}</b>
          </button>
        ))}
        <div className="nav-group-heading shortcut-heading">
          <span>快捷视图</span>
          <ListFilter size={13} />
        </div>
        {shortcuts.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            className={`nav-link shortcut${view === id ? " selected" : ""}`}
            onClick={() => select(id)}
          >
            <Icon size={16} />
            <span>{label}</span>
            {id === "saved" || id === "radar" ? (
              <b>{counts[id]}</b>
            ) : (
              <ChevronRight className="shortcut-arrow" size={12} />
            )}
          </button>
        ))}
      </nav>
      <button className="radar-settings" type="button" onClick={manage}>
        <span className="radar-settings-head">
          <span>
            <Radar size={16} />
            关键词雷达
          </span>
          <Settings2 size={14} />
        </span>
        <span className="radar-preview">
          {words.slice(0, 2).map((word) => (
            <i key={word}>{word}</i>
          ))}
          {words.length > 2 && <i>+{words.length - 2}</i>}
          {!words.length && <i>添加关键词</i>}
        </span>
      </button>
    </>
  );
}

export function Terminal({
  initialSnapshot,
  initialDates,
}: {
  initialSnapshot: IntelSnapshot;
  initialDates: string[];
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [dates, setDates] = useState(initialDates);
  const [date, setDate] = useState("latest");
  const [busy, setBusy] = useState<"refresh" | "archive" | null>(null);
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<View>("all");
  const [group, setGroup] = useState<TechSubGroup | "all">("all");
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [important, setImportant] = useState(false);
  const [hiddenAi, setHiddenAi] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [light, setLight] = useState(false);
  const [words, setWords] = useState(defaultKeywords);
  const [saved, setSaved] = useState<SavedItems>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.parse(initialSnapshot.updatedAt));
  const searchRef = useRef<HTMLInputElement>(null);
  const loadLock = useRef(false);

  useEffect(() => {
    setLight(readPreference<string>("theme", "dark") === "light");
    const storedWords = readPreference<unknown>("keywords", defaultKeywords);
    if (Array.isArray(storedWords))
      setWords(
        storedWords.filter(
          (word): word is string => typeof word === "string" && !!word.trim(),
        ),
      );
    const storedMarks = readPreference<SavedItems>("saved", {});
    if (storedMarks && typeof storedMarks === "object")
      setSaved(
        Object.fromEntries(
          Object.entries(storedMarks).filter(
            ([, entry]) =>
              entry?.item?.id &&
              Array.isArray(entry.item.tags) &&
              Array.isArray(entry.item.topicTags) &&
              typeof entry.note === "string",
          ),
        ),
      );
    setHiddenAi(readPreference<boolean>("hide-ai", false) === true);
    setCollapsed(readPreference<boolean>("collapse-brief", false) === true);
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    document.documentElement.style.colorScheme = light ? "light" : "dark";
  }, [light]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName));
      if (
        !modal &&
        (((event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "k") ||
          (!typing && event.key === "/"))
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  const persist = (key: string, value: unknown) => {
    if (!writePreference(key, value))
      setNotice("浏览器存储不可用，本次更改仅在当前页面保留。");
  };
  const select = (next: View) => {
    setView(next);
    setSource("");
    setGroup("all");
    setEditing(null);
    setModal(null);
  };
  const setKeywords = (next: string[]) => {
    setWords(next);
    persist("keywords", next);
  };
  const flipAi = () => {
    setHiddenAi(!hiddenAi);
    persist("hide-ai", !hiddenAi);
    if (group === "ai") setGroup("all");
  };
  const changeSaved = (next: SavedItems) => {
    setSaved(next);
    persist("saved", next);
  };
  const bookmark = (item: IntelItem) => {
    if (!saved[item.id])
      changeSaved({ ...saved, [item.id]: { item, note: "" } });
    setEditing(editing === item.id ? null : item.id);
  };
  const remove = (id: string) => {
    const next = { ...saved };
    delete next[id];
    changeSaved(next);
    setEditing(null);
  };

  const collection = useMemo(
    () =>
      snapshot.items.map((item) => {
        const text = searchableText(item);
        return { item, text, hits: radarTerms(text, words) };
      }),
    [snapshot.items, words],
  );
  const archiveBookmarks = useMemo(
    () =>
      Object.values(saved).map(({ item }) => {
        const text = searchableText(item);
        return { item, text, hits: radarTerms(text, words) };
      }),
    [saved, words],
  );
  const counts = useMemo(() => {
    const result: Record<View, number> = {
      all: collection.length,
      policy: 0,
      trade: 0,
      business: 0,
      investing: 0,
      tech: 0,
      papers: 0,
      blindspot: 0,
      newspapers: 0,
      synbio: 0,
      radar: 0,
      saved: archiveBookmarks.length,
    };
    collection.forEach(({ item, text, hits }) => {
      result[item.section]++;
      if (item.isMajorNewspaper) result.newspapers++;
      if (isSynbio(text)) result.synbio++;
      if (hits.length) result.radar++;
    });
    return result;
  }, [collection, archiveBookmarks.length]);
  const scoped = useMemo(
    () =>
      (view === "saved" ? archiveBookmarks : collection).filter(
        ({ item, text, hits }) => {
          if (view === "all" || view === "saved") return true;
          if (view === "newspapers") return item.isMajorNewspaper;
          if (view === "synbio") return isSynbio(text);
          if (view === "radar") return hits.length > 0;
          return item.section === view;
        },
      ),
    [collection, archiveBookmarks, view],
  );
  const filtered = useMemo(
    () =>
      scoped
        .filter(
          ({ item, text }) =>
            (!source || source === item.sourceId) &&
            (!important || item.importance >= 4) &&
            (view !== "tech" || group === "all" || group === item.subGroup) &&
            (!hiddenAi || (view !== "tech" && view !== "all") || !isAi(item)) &&
            text.includes(query.trim().toLowerCase()),
        )
        .sort(
          (a, b) =>
            (Date.parse(b.item.publishedAt) || 0) -
            (Date.parse(a.item.publishedAt) || 0),
        ),
    [scoped, source, important, view, group, hiddenAi, query],
  );
  const sourceOptions = useMemo(
    () =>
      [
        ...new Map(
          scoped.map(({ item }) => [item.sourceId, item.sourceName]),
        ).entries(),
      ].sort((a, b) => a[1].localeCompare(b[1], "zh-CN")),
    [scoped],
  );
  const title =
    [overview, ...sections, ...shortcuts].find((entry) => entry.id === view)
      ?.label || overview.label;

  async function load(nextDate: string, refresh = false) {
    if (loadLock.current) return;
    loadLock.current = true;
    setBusy(refresh ? "refresh" : "archive");
    setNotice("");
    try {
      const response = await fetch(
        refresh
          ? "/api/refresh"
          : `/api/intel?date=${encodeURIComponent(nextDate)}`,
        { method: refresh ? "POST" : "GET", cache: "no-store" },
      );
      const payload = await response.json();
      if (!response.ok || !Array.isArray(payload.snapshot?.items))
        throw new Error(payload.error || "无法读取情报快照，请稍后重试。");
      setSnapshot(payload.snapshot);
      setDates(payload.dates ?? dates);
      setDate(nextDate);
      setSource("");
      setEditing(null);
      setNow(Date.now());
      if (refresh)
        setNotice(
          `同步完成，${payload.snapshot.sourceHealth.filter((entry: { status: string }) => entry.status === "ok").length} 个来源采集成功。`,
        );
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "连接失败，请稍后重试。",
      );
    } finally {
      setBusy(null);
      loadLock.current = false;
    }
  }

  function exportNotes() {
    const pieces = Object.values(saved).map(
      ({ item, note }) =>
        `## ${item.summaryZh || item.title}\n\n[${item.sourceName}](${item.url}) · ${fullTime(item.publishedAt)}\n\n${item.businessNote ? `${item.businessNote}\n\n` : ""}${note || "（尚无笔记）"}\n`,
    );
    const url = URL.createObjectURL(
      new Blob(["\uFEFF# Intel Radar 收藏笔记\n\n", pieces.join("\n")], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `intel-radar-notes-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const navProps = {
    view,
    select,
    counts,
    words,
    manage: () => setModal("keywords"),
  };
  const snapshotLabel = snapshot.isSeed
    ? "起始快照"
    : date === "latest"
      ? "最新快照"
      : "历史快照";
  return (
    <div className="terminal" data-theme={light ? "light" : "dark"}>
      <a className="skip-link" href="#main">
        跳到情报流
      </a>
      <header className="masthead">
        <div className="brand-group">
          <button
            type="button"
            className="icon-btn mobile-menu"
            aria-label="打开栏目导航"
            onClick={() => setModal("nav")}
          >
            <Menu size={19} />
          </button>
          <BrandMark />
          <span className="wordmark">
            INTEL <b>RADAR</b>
          </span>
          <i className="brand-slash">{"//"}</i>
          <span className="brand-cn">独立情报中枢</span>
        </div>
        <div className="command-status">
          <button
            type="button"
            className={`ai-pill ${snapshot.ai.enabled ? "ai-on" : ""}`}
            aria-haspopup="dialog"
            onClick={() => setModal("ai")}
            title={
              snapshot.ai.enabled
                ? `${snapshot.ai.provider} / ${snapshot.ai.model} · 查看中文简报设置`
                : "查看 AI 翻译与中文简报设置"
            }
          >
            <span className="status-dot" />
            {snapshot.ai.enabled ? snapshot.ai.model : "原文摘录模式"}
          </button>
          <span
            className="header-sync"
            title={`最近同步（北京时间）${fullTime(snapshot.updatedAt)}`}
          >
            <Clock3 size={13} />
            {fullTime(snapshot.updatedAt)}
          </span>
          <i className="top-divider" />
          <button
            className="health-trigger"
            onClick={() => setModal("health")}
            title="检查来源健康"
          >
            <Activity size={15} />
            <span>来源健康</span>
          </button>
          <button
            className="icon-btn theme-button"
            aria-label={light ? "切换深色模式" : "切换浅色模式"}
            title={light ? "深色模式" : "浅色模式"}
            onClick={() => {
              setLight(!light);
              persist("theme", !light ? "light" : "dark");
            }}
          >
            {light ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>
      <div className="shell">
        <aside className="sidebar">
          <SideNav {...navProps} />
        </aside>
        <main id="main" className="workspace">
          <div className="workspace-inner">
            <div className="workspace-title">
              <div>
                <div className="breadcrumb">
                  <Radio size={12} />
                  <span>监测工作台</span>
                  <ChevronRight size={11} />
                  <span>{view === "all" ? "全部频道" : title}</span>
                </div>
                <div className="title-line">
                  <h1>{title}</h1>
                  <span className="edition-tag">
                    <i />
                    {snapshotLabel}
                  </span>
                </div>
              </div>
              <div className="edition-actions">
                <label className="select-control archive-control">
                  <CalendarDays size={14} />
                  <select
                    aria-label="选择情报归档日期"
                    value={date}
                    disabled={!!busy}
                    onChange={(event) => void load(event.target.value)}
                  >
                    <option value="latest">最新归档</option>
                    {dates.map((day) => (
                      <option value={day} key={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={12} />
                </label>
                <button
                  className="button accent-button refresh-button"
                  onClick={() => void load("latest", true)}
                  disabled={!!busy}
                >
                  <RefreshCw size={14} className={busy ? "spin" : ""} />
                  {busy === "refresh" ? "同步中…" : "刷新情报"}
                </button>
              </div>
            </div>
            {notice && (
              <div className="notice" role="status">
                <Activity size={15} />
                <span>{notice}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="关闭提示"
                  onClick={() => setNotice("")}
                >
                  <X size={14} />
                </button>
              </div>
            )}
            {busy === "archive" && (
              <div className="notice" role="status">
                正在切换归档…
              </div>
            )}
            <Briefing
              snapshot={snapshot}
              hits={counts.radar}
              collapsed={collapsed}
              toggle={() => {
                setCollapsed(!collapsed);
                persist("collapse-brief", !collapsed);
              }}
              showHits={() => select("radar")}
            />
            <section className="feed" aria-label="情报流" aria-busy={!!busy}>
              <div className="feed-heading">
                <div className="feed-title">
                  <AudioLines size={18} />
                  <h2>{view === "saved" ? "收藏情报" : "情报流"}</h2>
                  <span className="feed-counter">{filtered.length}</span>
                </div>
                <div className="list-mode" aria-label="快扫模式">
                  <button
                    aria-pressed={!important}
                    onClick={() => setImportant(false)}
                  >
                    <List size={13} />
                    全量快扫
                  </button>
                  <button
                    aria-pressed={important}
                    onClick={() => setImportant(true)}
                  >
                    <Star size={12} />
                    仅看重点
                  </button>
                </div>
              </div>
              {view === "tech" && (
                <div className="tech-subnav" aria-label="科技分组">
                  {techGroups.map((entry) => (
                    <button
                      key={entry.value}
                      aria-pressed={entry.value === group}
                      onClick={() => {
                        setGroup(entry.value);
                        if (entry.value === "ai" && hiddenAi) {
                          setHiddenAi(false);
                          persist("hide-ai", false);
                        }
                      }}
                    >
                      {entry.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="scan-tools">
                <label className="search-field feed-search">
                  <Search size={15} />
                  <input
                    ref={searchRef}
                    aria-label="搜索情报"
                    placeholder="搜索标题、来源或关键词…"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  {query ? (
                    <button
                      className="clear-search"
                      type="button"
                      aria-label="清除搜索"
                      onClick={() => {
                        setQuery("");
                        searchRef.current?.focus();
                      }}
                    >
                      <X size={13} />
                    </button>
                  ) : (
                    <kbd>/</kbd>
                  )}
                </label>
                <label className="select-control source-filter">
                  <ListFilter size={14} />
                  <select
                    aria-label="筛选来源"
                    value={source}
                    onChange={(event) => setSource(event.target.value)}
                  >
                    <option value="">全部来源</option>
                    {sourceOptions.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={12} />
                </label>
                <button
                  type="button"
                  className="tools-button keyword-trigger"
                  aria-label="关键词雷达"
                  onClick={() => setModal("keywords")}
                >
                  <Radar size={14} />
                  <span>关键词雷达</span>
                </button>
                {(view === "all" || view === "tech") && (
                  <button
                    className="ai-switch"
                    role="switch"
                    aria-checked={hiddenAi}
                    onClick={flipAi}
                  >
                    <span className="switch-track">
                      <i />
                    </span>
                    屏蔽 AI
                  </button>
                )}
                {view === "saved" && (
                  <button
                    type="button"
                    className="tools-button export-button"
                    onClick={exportNotes}
                    disabled={!archiveBookmarks.length}
                  >
                    <Download size={14} />
                    导出笔记
                  </button>
                )}
              </div>
              <div className="feed-list">
                <div className="feed-grid feed-labels" aria-hidden="true">
                  <span>情报来源</span>
                  <span>标题与摘要</span>
                  <span className="time-label">
                    <ArrowDownWideNarrow size={12} />
                    发布时间
                  </span>
                  <span className="actions-label">操作</span>
                </div>
                {filtered.map(({ item, hits }) => (
                  <FeedRow
                    key={item.id}
                    item={item}
                    hits={hits}
                    saved={!!saved[item.id]}
                    editing={editing === item.id}
                    note={saved[item.id]?.note || ""}
                    now={now}
                    open={() => bookmark(item)}
                    close={() => setEditing(null)}
                    remove={() => remove(item.id)}
                    changeNote={(note) =>
                      changeSaved({ ...saved, [item.id]: { item, note } })
                    }
                  />
                ))}
                {!filtered.length && (
                  <div className="empty-state">
                    {view === "saved" && !counts.saved ? (
                      <Bookmark size={26} />
                    ) : (
                      <FileSearch size={27} />
                    )}
                    <h3>
                      {view === "saved" && !counts.saved
                        ? "还没有收藏的情报"
                        : "没有匹配的情报"}
                    </h3>
                    <p>
                      {view === "saved" && !counts.saved
                        ? "点击情报旁的书签即可保存原文与商业洞察笔记。"
                        : view === "radar" && !counts.radar
                          ? "当前快照没有命中已关注的关键词。"
                          : "试试调整关键词、来源或快扫条件。"}
                    </p>
                    {view === "radar" ? (
                      <button
                        className="tools-button"
                        onClick={() => setModal("keywords")}
                      >
                        <SlidersHorizontal size={13} />
                        管理关键词
                      </button>
                    ) : view === "saved" && !counts.saved ? (
                      <button
                        className="tools-button"
                        onClick={() => select("all")}
                      >
                        浏览全部情报
                        <ArrowRight size={13} />
                      </button>
                    ) : (
                      <button
                        className="tools-button"
                        onClick={() => {
                          setSource("");
                          setQuery("");
                          setImportant(false);
                          setGroup("all");
                          setHiddenAi(false);
                          persist("hide-ai", false);
                        }}
                      >
                        重置筛选
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        </main>
      </div>
      {modal === "ai" && <AiSetupDialog ai={snapshot.ai} close={() => setModal(null)} />}
      {modal === "health" && (
        <HealthDialog snapshot={snapshot} close={() => setModal(null)} />
      )}
      {modal === "keywords" && (
        <RadarDialog
          words={words}
          setWords={setKeywords}
          close={() => setModal(null)}
        />
      )}
      {modal === "nav" && (
        <Dialog
          title="栏目导航"
          close={() => setModal(null)}
          variant="nav-dialog"
        >
          <SideNav {...navProps} />
        </Dialog>
      )}
    </div>
  );
}
