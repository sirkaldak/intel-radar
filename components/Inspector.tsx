"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  Check,
  CircleAlert,
  Clock3,
  Copy,
  Plus,
  Radar,
  Search,
  X,
} from "lucide-react";
import type { IntelSnapshot } from "@/lib/types";
import { fullTime } from "./terminal-data";

export function Dialog({
  title,
  children,
  close,
  variant = "",
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  variant?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = oldOverflow;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`dialog ${variant}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-heading">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={close}
            aria-label="关闭窗口"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

const providers = { deepseek: "DeepSeek", gemini: "Gemini", openai: "OpenAI" } as const;
type Provider = keyof typeof providers;

export function AiSetupDialog({ ai, close }: { ai: IntelSnapshot["ai"]; close: () => void }) {
  const [provider, setProvider] = useState<Provider>(
    ai.provider === "gemini" || ai.provider === "openai" ? ai.provider : "deepseek",
  );
  const [feedback, setFeedback] = useState("");
  const example = `LLM_PROVIDER=${provider}\nLLM_API_KEY=替换为你的密钥`;

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(example);
      setFeedback(`已复制 ${providers[provider]} 配置`);
    } catch {
      setFeedback("请选中下方两行配置并手动复制。");
    }
  }

  return (
    <Dialog title="中文简报设置" close={close}>
      <p className="dialog-intro">
        {ai.enabled ? `当前快照使用 ${ai.provider} / ${ai.model}。` : "当前快照使用原文摘录。"}
        启用 AI 后，外文报道会译成中文。首句交代来源和事实，紧接的粗体句说明背景或商业影响。
      </p>
      <div className="provider-picker" role="group" aria-label="选择 AI 服务商">
        {(Object.keys(providers) as Provider[]).map((id) => (
          <button type="button" key={id} aria-pressed={provider === id}
            onClick={() => { setProvider(id); setFeedback(""); }}>
            {providers[id]}
          </button>
        ))}
      </div>
      <p className="setup-instruction">将以下两行写入项目根目录的 <code>.env.local</code>，并填入自己的 {providers[provider]} 密钥。</p>
      <div className="env-example">
        <button type="button" className="tools-button" aria-label={`复制 ${providers[provider]} 配置`} onClick={copyExample}>
          <Copy size={13} />复制
        </button>
        <pre><code>{example}</code></pre>
      </div>
      <p className="copy-feedback" role="status">{feedback}</p>
      <p className="setup-instruction">保存后重启本机服务并点击「刷新情报」，或运行 <code>npm run fetch</code>。新简报会随下一次成功采集写入快照。</p>
    </Dialog>
  );
}

const statusLabels = {
  ok: "正常",
  failed: "失败",
  pending: "待采集",
  disabled: "已停用",
};

export function HealthDialog({
  snapshot,
  close,
}: {
  snapshot: IntelSnapshot;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const [failedOnly, setFailedOnly] = useState(false);
  const { sourceHealth } = snapshot;
  const ok = sourceHealth.filter((entry) => entry.status === "ok").length;
  const failed = sourceHealth.filter(
    (entry) => entry.status === "failed",
  ).length;
  const rows = sourceHealth.filter(
    (entry) =>
      (!failedOnly || entry.status === "failed") &&
      `${entry.name} ${entry.sourceId} ${entry.endpoint || ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );

  return (
    <Dialog title="来源健康检查" close={close} variant="health-dialog">
      <p className="dialog-intro">
        {sourceHealth.length} 个情报来源 <span>·</span> 快照时间{" "}
        {fullTime(snapshot.updatedAt)}
      </p>
      <div className="health-stats">
        <span>
          <Activity size={15} /> {ok} 正常
        </span>
        <span>
          <CircleAlert size={15} /> {failed} 失败
        </span>
        <span>
          <Clock3 size={15} /> {sourceHealth.length - ok - failed} 待采集 / 停用
        </span>
      </div>
      <div className="health-controls">
        <label className="search-field">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索来源或镜像…"
            aria-label="搜索来源或镜像"
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={failedOnly}
            onChange={(event) => setFailedOnly(event.target.checked)}
          />
          仅看失败
        </label>
      </div>
      <div className="health-scroll" tabIndex={0} aria-label="来源状态列表">
        {rows.map((entry) => (
          <div className="health-entry" key={entry.sourceId}>
            <div className="health-name">
              <strong>{entry.name}</strong>
              <span className={`source-status ${entry.status}`}>
                {entry.status === "ok" && <Check size={11} />}{" "}
                {statusLabels[entry.status]}
              </span>
            </div>
            <div className="health-meta">
              {entry.count} 条 <span>·</span> {entry.latencyMs} ms{" "}
              {entry.retained ? ` · 保留 ${entry.retained} 条` : ""}
            </div>
            {entry.endpoint && (
              <div className="endpoint">
                采集端点 <code>{entry.endpoint}</code>
              </div>
            )}
            {entry.error && <p className="source-error">{entry.error}</p>}
          </div>
        ))}
        {rows.length === 0 && <p className="dialog-empty">没有匹配的来源</p>}
      </div>
    </Dialog>
  );
}

export function RadarDialog({
  words,
  setWords,
  close,
}: {
  words: string[];
  setWords: (next: string[]) => void;
  close: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const save = () => {
    const word = draft.trim();
    if (!word) return;
    if (words.some((term) => term.toLowerCase() === word.toLowerCase())) {
      setError("这个关键词已在雷达中。");
      return;
    }
    setWords([...words, word]);
    setError("");
    setDraft("");
  };

  return (
    <Dialog title="关键词雷达" close={close} variant="radar-dialog">
      <p className="dialog-intro">
        跟踪标题、摘要与标签中出现的关键词。命中的情报会出现在「命中雷达」中。
      </p>
      <form
        className="keyword-form"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="search-field">
          <Radar size={15} />
          <input
            autoFocus
            value={draft}
            maxLength={80}
            onChange={(event) => {
              setDraft(event.target.value);
              setError("");
            }}
            placeholder="输入关注的关键词"
            aria-label="新关键词"
          />
        </label>
        <button className="button accent-button" disabled={!draft.trim()}>
          <Plus size={15} />
          添加
        </button>
      </form>
      {error && (
        <p className="source-error" role="status">
          {error}
        </p>
      )}
      <div className="keyword-heading">
        已关注 <span className="mono">{words.length}</span>
      </div>
      <div className="keyword-list">
        {words.map((word) => (
          <span key={word}>
            {word}
            <button
              type="button"
              title={`移除 ${word}`}
              aria-label={`移除 ${word}`}
              onClick={() => setWords(words.filter((term) => term !== word))}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        {words.length === 0 && (
          <p className="dialog-empty">添加第一个关键词以启用雷达。</p>
        )}
      </div>
    </Dialog>
  );
}
