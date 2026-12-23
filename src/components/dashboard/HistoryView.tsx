import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Search, Trash2, Wand2 } from 'lucide-react';
import { HistoryEntry, VibeModeId } from '../../shared/types';
import { VIBE_MODE_MAP, VIBE_MODES } from '../../shared/vibes';

interface HistoryViewProps {
  history: HistoryEntry[];
  onCopy: (text: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function HistoryView({
  history,
  onCopy,
  onDelete,
  onClearAll,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filterVibe, setFilterVibe] = useState<VibeModeId | 'all'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((entry) => {
      if (filterVibe !== 'all' && entry.vibeMode !== filterVibe) return false;
      if (!q) return true;
      return (
        entry.finalText.toLowerCase().includes(q) ||
        entry.vibeTag.toLowerCase().includes(q) ||
        (entry.selectedText?.toLowerCase().includes(q) ?? false) ||
        entry.mode.toLowerCase().includes(q)
      );
    });
  }, [history, query, filterVibe]);

  const handleCopy = async (entry: HistoryEntry) => {
    await onCopy(entry.finalText);
    setCopiedId(entry.id);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === entry.id ? null : cur));
    }, 1500);
  };

  const handleClear = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3000);
      return;
    }
    setConfirmClear(false);
    await onClearAll();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">history</h1>
          <p className="mt-1 text-xs text-zinc-400">
            {history.length} recent dictations stored locally on this device
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={() => void handleClear()}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              confirmClear
                ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {confirmClear ? 'click again to clear' : 'clear all'}
          </button>
        )}
      </div>

      {/* Search + Filter chips */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="search yaps, vibe tags, or magic edits..."
            className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-10 pr-4 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilterVibe('all')}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
              filterVibe === 'all'
                ? 'border-white/25 bg-white/15 text-zinc-50'
                : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            all ({history.length})
          </button>
          {VIBE_MODES.map((m) => {
            const active = filterVibe === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setFilterVibe(m.id)}
                className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition"
                style={{
                  borderColor: active ? m.borderRgba : 'rgba(255,255,255,0.08)',
                  backgroundColor: active ? m.softBgRgba : 'rgba(255,255,255,0.02)',
                  color: active ? m.accentHex : '#a1a1aa',
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Timeline list */}
      {filtered.length === 0 ? (
        <div className="neo-glass-card flex flex-col items-center justify-center rounded-2xl py-16 text-center">
          <p className="text-sm font-medium text-zinc-300">no yaps here yet</p>
          <p className="mt-1 text-xs text-zinc-500">
            {history.length === 0
              ? 'hit your global hotkey or click the floating pill mic to start.'
              : 'try a different search term or vibe filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <AnimatePresence initial={false}>
            {filtered.map((entry) => {
              const vibe = VIBE_MODE_MAP[entry.vibeMode];
              const isCopied = copiedId === entry.id;
              return (
                <motion.div
                  key={entry.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.18 }}
                  className="neo-glass-card group rounded-2xl p-4 transition hover:border-white/15"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${vibe.badgeClass}`}
                      >
                        {vibe.label}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                        {entry.vibeTag}
                      </span>
                      {entry.mode === 'edit' && (
                        <span className="flex items-center gap-1 rounded-full border border-orange-400/25 bg-orange-400/10 px-2 py-0.5 text-[10px] text-orange-300">
                          <Wand2 className="h-2.5 w-2.5" />
                          edit
                        </span>
                      )}
                      {entry.isMock && (
                        <span className="rounded bg-amber-400/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-amber-300">
                          demo
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-zinc-500">
                        {entry.latencyMs}ms · {formatRelativeTime(entry.timestamp)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(entry)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/15 hover:text-zinc-50"
                        title="Copy text"
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-lime-300" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(entry.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-zinc-500 opacity-0 transition hover:border-rose-400/25 hover:bg-rose-500/10 hover:text-rose-300 group-hover:opacity-100"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {entry.selectedText && (
                    <div className="mb-2 rounded-lg border border-white/[0.06] bg-black/30 px-2.5 py-1.5 text-[11px] text-zinc-500">
                      <span className="mr-1.5 font-mono text-[9px] uppercase tracking-wider text-zinc-600">
                        before:
                      </span>
                      <span className="line-clamp-2">{entry.selectedText}</span>
                    </div>
                  )}

                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-zinc-100">
                    {entry.finalText}
                  </p>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
