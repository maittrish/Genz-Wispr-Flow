import { motion } from 'framer-motion';
import { Clock, Flame, MessageSquareText, Sparkles, Zap } from 'lucide-react';
import { AppSettings, AppStats, HistoryEntry, VibeModeId } from '../../shared/types';
import { VIBE_MODES } from '../../shared/vibes';

interface StatsViewProps {
  stats: AppStats;
  history: HistoryEntry[];
  settings: AppSettings;
  onSelectVibe: (vibe: VibeModeId) => Promise<void>;
  onOpenSettings: () => void;
}

function formatTimeSaved(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function StatsView({
  stats,
  history,
  settings,
  onSelectVibe,
  onOpenSettings,
}: StatsViewProps) {
  const countsByVibe = VIBE_MODES.reduce((acc, m) => {
    acc[m.id] = history.filter((h) => h.vibeMode === m.id).length;
    return acc;
  }, {} as Record<VibeModeId, number>);

  const maxVibeCount = Math.max(1, ...Object.values(countsByVibe));
  const hasKey = Boolean(settings.apiKey || settings.hasEnvKey);

  return (
    <div className="space-y-6">
      {/* Header + Streak Badge */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            your yap stats
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            single-call gemini 2.5 flash pipeline · avg{' '}
            <span className="font-mono text-zinc-200">
              {stats.avgLatencyMs > 0 ? `${stats.avgLatencyMs}ms` : '—'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!hasKey && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-400/20"
            >
              {settings.mockMode ? 'demo mode · add key' : 'add GEMINI_API_KEY'}
            </button>
          )}
          <div className="flex items-center gap-1.5 rounded-full border border-orange-400/30 bg-orange-500/10 px-3 py-1.5">
            <Flame className="h-3.5 w-3.5 text-orange-400" />
            <span className="text-xs font-semibold text-orange-200">
              {stats.streakDays} day streak
            </span>
          </div>
        </div>
      </div>

      {/* 4 Core Metric Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'yaps today',
            value: stats.yapsToday.toLocaleString(),
            sub: `${stats.totalYaps} total logged`,
            icon: MessageSquareText,
            accent: '#b4ff39',
          },
          {
            label: 'words saved',
            value: stats.wordsSaved.toLocaleString(),
            sub: 'filler & fluff killed',
            icon: Sparkles,
            accent: '#c084fc',
          },
          {
            label: 'time saved',
            value: formatTimeSaved(stats.timeSavedSeconds),
            sub: `${stats.wordsOutput.toLocaleString()} words shipped`,
            icon: Clock,
            accent: '#22d3ee',
          },
          {
            label: 'avg latency',
            value: stats.avgLatencyMs > 0 ? `${stats.avgLatencyMs}ms` : '—',
            sub: '1 api call / utterance',
            icon: Zap,
            accent: '#fb7185',
          },
        ].map((card, i) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, type: 'spring', stiffness: 360, damping: 28 }}
              className="neo-glass-card relative overflow-hidden rounded-2xl p-4"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-15 blur-2xl"
                style={{ backgroundColor: card.accent }}
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-400">
                  {card.label}
                </span>
                <Icon className="h-3.5 w-3.5" style={{ color: card.accent }} />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight text-zinc-50">
                {card.value}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">{card.sub}</p>
            </motion.div>
          );
        })}
      </div>

      {/* Vibe Modes Switcher & Usage */}
      <div className="neo-glass-card rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">vibe modes</h2>
            <p className="text-[11px] text-zinc-500">
              click to set default · cycle anytime with{' '}
              <span className="font-mono text-zinc-300">
                {settings.cycleVibeHotkey.replace('CommandOrControl', '⌘/Ctrl')}
              </span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {VIBE_MODES.map((m) => {
            const active = settings.defaultVibeMode === m.id;
            const count = countsByVibe[m.id] ?? 0;
            const pct = Math.round((count / maxVibeCount) * 100);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => void onSelectVibe(m.id)}
                className="group relative flex flex-col justify-between overflow-hidden rounded-xl border p-3.5 text-left transition hover:bg-white/[0.04]"
                style={{
                  borderColor: active ? m.borderRgba : 'rgba(255,255,255,0.07)',
                  backgroundColor: active ? m.softBgRgba : 'rgba(255,255,255,0.02)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor: m.accentHex,
                          boxShadow: `0 0 8px ${m.accentHex}`,
                        }}
                      />
                      <span className="text-xs font-semibold text-zinc-100">
                        {m.label}
                      </span>
                    </div>
                    {active ? (
                      <span
                        className="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-950"
                        style={{ backgroundColor: m.accentHex }}
                      >
                        active
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-zinc-500">
                        {count}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                    {m.description}
                  </p>
                </div>

                {/* Usage bar */}
                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-white/5">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${count > 0 ? Math.max(8, pct) : 0}%`,
                      backgroundColor: m.accentHex,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Start Hint */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-xs text-zinc-400">
        <div className="flex flex-wrap items-center gap-2">
          <span>pro tip: highlight text in any app and hit</span>
          <kbd className="rounded-md border border-white/15 bg-black/50 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
            {settings.hotkey.replace('CommandOrControl', '⌘/Ctrl')}
          </kbd>
          <span>for Magic Edit.</span>
        </div>
        <span className="font-mono text-[10px] text-zinc-500">
          {settings.triggerMode === 'hold' ? 'hold-to-talk' : 'toggle-to-talk'}
        </span>
      </div>
    </div>
  );
}
