import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart3,
  History,
  Minus,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { AppSettings, AppStats, HistoryEntry, VibeModeId } from '../../shared/types';
import { VIBE_MODE_MAP } from '../../shared/vibes';
import { StatsView } from './StatsView';
import { HistoryView } from './HistoryView';
import { SettingsView } from './SettingsView';

type TabId = 'stats' | 'history' | 'settings';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'stats', label: 'stats', icon: BarChart3 },
  { id: 'history', label: 'history', icon: History },
  { id: 'settings', label: 'settings', icon: Settings },
];

export function Dashboard() {
  const [tab, setTab] = useState<TabId>('stats');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [stats, setStats] = useState<AppStats>({
    yapsToday: 0,
    totalYaps: 0,
    wordsOutput: 0,
    wordsSaved: 0,
    timeSavedSeconds: 0,
    streakDays: 0,
    avgLatencyMs: 0,
  });

  const refreshAll = useCallback(async () => {
    const [s, h, st] = await Promise.all([
      window.yapflow.getSettings(),
      window.yapflow.getHistory(),
      window.yapflow.getStats(),
    ]);
    setSettings(s);
    setHistory(h);
    setStats(st);
  }, []);

  useEffect(() => {
    void refreshAll();
    const unsubSettings = window.yapflow.onSettingsChanged((s) => setSettings(s));
    const unsubHistory = window.yapflow.onHistoryUpdated((h) => {
      setHistory(h);
      void window.yapflow.getStats().then(setStats);
    });
    const unsubTab = window.yapflow.onNavigateTab((next) => setTab(next));
    return () => {
      unsubSettings();
      unsubHistory();
      unsubTab();
    };
  }, [refreshAll]);

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const updated = await window.yapflow.updateSettings(patch);
    setSettings(updated);
  };

  const handleSelectVibe = async (vibe: VibeModeId) => {
    await handleUpdateSettings({ defaultVibeMode: vibe });
  };

  const handleDeleteHistory = async (id: string) => {
    const next = await window.yapflow.deleteHistoryItem(id);
    setHistory(next);
    setStats(await window.yapflow.getStats());
  };

  const handleClearHistory = async () => {
    await window.yapflow.clearHistory();
    setHistory([]);
    setStats(await window.yapflow.getStats());
  };

  const activeVibe = settings ? VIBE_MODE_MAP[settings.defaultVibeMode] : VIBE_MODE_MAP.yapping;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-obsidian text-zinc-100">
      {/* Subtle shifting ambient aura */}
      <div
        aria-hidden
        className="pointer-events-none fixed -right-32 -top-32 h-[380px] w-[380px] rounded-full opacity-[0.09] blur-[110px] transition-colors duration-700"
        style={{ backgroundColor: activeVibe.accentHex }}
      />
      <div
        aria-hidden
        className="pointer-events-none fixed -bottom-40 left-10 h-[340px] w-[340px] rounded-full opacity-[0.06] blur-[120px]"
        style={{ backgroundColor: '#c084fc' }}
      />

      {/* Custom Frameless Titlebar */}
      <header className="drag-region relative z-10 flex h-11 shrink-0 items-center justify-between border-b border-white/[0.06] bg-black/30 px-4 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 rounded-full transition-colors"
            style={{
              backgroundColor: activeVibe.accentHex,
              boxShadow: `0 0 10px ${activeVibe.accentHex}`,
            }}
          />
          <span className="text-sm font-bold tracking-tight text-zinc-100">
            yapflow
          </span>
          <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-zinc-400">
            {settings?.mockMode ? 'demo' : 'gemini 2.5 flash'}
          </span>
        </div>

        <div className="no-drag flex items-center gap-1">
          <button
            type="button"
            onClick={() => window.yapflow.minimizeDashboard()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
            title="Minimize"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.yapflow.toggleMaximizeDashboard()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
            title="Maximize"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => window.yapflow.hideDashboard()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-rose-500/20 hover:text-rose-200"
            title="Hide to tray"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Layout */}
      <div className="relative z-10 flex min-h-0 flex-1">
        {/* Sidebar */}
        <aside className="flex w-48 shrink-0 flex-col justify-between border-r border-white/[0.06] bg-black/20 p-3">
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                    active ? 'text-zinc-50' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="dash-nav-active"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="absolute inset-0 rounded-xl border border-white/10 bg-white/[0.07]"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4" />
                  <span className="relative z-10">{item.label}</span>
                  {item.id === 'history' && history.length > 0 && (
                    <span className="relative z-10 ml-auto font-mono text-[10px] text-zinc-500">
                      {history.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                active vibe
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: activeVibe.accentHex }}
                />
                <span className="text-xs font-semibold text-zinc-100">
                  {activeVibe.label}
                </span>
              </div>
              <p className="mt-1 font-mono text-[10px] text-zinc-500">
                {settings?.hotkey ?? 'Alt+Space'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.yapflow.quitApp()}
              className="w-full rounded-lg py-1.5 text-[11px] text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-300"
            >
              quit yapflow
            </button>
          </div>
        </aside>

        {/* Scrollable Content */}
        <main className="min-w-0 flex-1 overflow-y-auto p-6">
          {!settings ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              loading yapflow...
            </div>
          ) : tab === 'stats' ? (
            <StatsView
              stats={stats}
              history={history}
              settings={settings}
              onSelectVibe={handleSelectVibe}
              onOpenSettings={() => setTab('settings')}
            />
          ) : tab === 'history' ? (
            <HistoryView
              history={history}
              onCopy={(text) => window.yapflow.copyText(text)}
              onDelete={handleDeleteHistory}
              onClearAll={handleClearHistory}
            />
          ) : (
            <SettingsView settings={settings} onUpdate={handleUpdateSettings} />
          )}
        </main>
      </div>
    </div>
  );
}
