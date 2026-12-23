import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Check,
  Copy,
  Cpu,
  History,
  Mic,
  Settings,
  Sparkles,
  Terminal,
  Wand2,
  Zap,
} from 'lucide-react';
import { AppSettings, AppStats, HistoryEntry, VibeModeId } from '../../shared/types';
import { VIBE_MODE_MAP, VIBE_MODES, getNextVibeMode } from '../../shared/vibes';
import {
  emitWebHotkeyState,
  registerWebScratchpadHooks,
} from '../../lib/browserBridge';
import { FloatingPill } from '../FloatingPill';
import { StatsView } from '../dashboard/StatsView';
import { HistoryView } from '../dashboard/HistoryView';
import { SettingsView } from '../dashboard/SettingsView';

type DashTab = 'stats' | 'history' | 'settings';

const SAMPLE_BEFORE_AFTER: Record<VibeModeId, { spoken: string; output: string; tag: string }> = {
  yapping: {
    spoken: 'uh yeah so like basically i just finished the UI pass and um ngl the glow looks sick',
    output: 'just finished the ui pass and ngl the glow looks sick',
    tag: 'clean yap',
  },
  lock_in: {
    spoken: 'so we should merge the PR today, um check the macOS permissions, and maybe ship the web demo too',
    output: '- Merge PR today\n- Verify macOS Accessibility prompt\n- Ship the live web demo',
    tag: 'locked in',
  },
  hinglish: {
    spoken: 'bhai um scene ekdum sorted hai just ye feature push karna hai phir chai pe milte hain',
    output: 'bhai scene ekdum sorted hai, bas ye feature push karna hai phir chai pe milte hain',
    tag: 'ekdum clean',
  },
  prompt: {
    spoken: 'make me a type-safe adapter so i can swap gemini flash for websocket streaming later without changing the ui',
    output:
      'Create a TypeScript `TranscribeProvider` interface with two implementations: a Gemini 2.5 Flash single-call provider and a WebSocket streaming adapter. Keep IPC contracts unchanged and return strict JSON.',
    tag: 'prompt ready',
  },
  roast_rewrite: {
    spoken: '[selected corporate email] → "make this sound less robotic and cut the fluff"',
    output: 'quick bump — dropped the deck below, lmk what you think whenever you get a sec.',
    tag: 'de-roboted',
  },
};

const MAGIC_PRESETS = [
  'I hope this email finds you well. Kindly review the attached document at your earliest convenience and please do not hesitate to reach out.',
  'Per my last email, moving forward we should circle back on the Q3 roadmap synergy items before EOD.',
  'Thank you so much for your patience! I would be more than happy to assist you with this request.',
];

export function WebApp() {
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
  const [dashTab, setDashTab] = useState<DashTab>('stats');
  const [scratchpad, setScratchpad] = useState(MAGIC_PRESETS[0]);
  const [useMagicEdit, setUseMagicEdit] = useState(true);
  const [lastOutput, setLastOutput] = useState<{
    finalText: string;
    vibeTag: string;
    vibeMode: VibeModeId;
    mode: 'dictate' | 'edit' | 'command';
    latencyMs: number;
    isMock: boolean;
  } | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [desktopOs, setDesktopOs] = useState<'win' | 'mac'>('win');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);

  const dashboardRef = useRef<HTMLElement | null>(null);
  const scratchpadRef = useRef(scratchpad);
  const magicRef = useRef(useMagicEdit);
  scratchpadRef.current = scratchpad;
  magicRef.current = useMagicEdit;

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
    document.documentElement.classList.add('web-mode');
    void refreshAll();

    const unsubSettings = window.yapflow.onSettingsChanged((s) => setSettings(s));
    const unsubHistory = window.yapflow.onHistoryUpdated((h) => {
      setHistory(h);
      void window.yapflow.getStats().then(setStats);
    });
    const unsubNav = window.yapflow.onNavigateTab((tab) => {
      setDashTab(tab);
      dashboardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    const unsubScratch = registerWebScratchpadHooks({
      getSelection: () => (magicRef.current ? scratchpadRef.current.trim() : ''),
      onOutput: (out) => {
        setLastOutput(out);
        if (out.mode === 'edit') {
          setScratchpad(out.finalText);
        }
      },
      onNavigateDashboard: (tab) => {
        if (tab) setDashTab(tab);
        dashboardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    });

    return () => {
      document.documentElement.classList.remove('web-mode');
      unsubSettings();
      unsubHistory();
      unsubNav();
      unsubScratch();
    };
  }, [refreshAll]);

  // Browser hotkeys: Alt+Space toggles recording, Ctrl/Cmd+Shift+Y cycles vibe
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if (e.altKey && e.code === 'Space') {
        e.preventDefault();
        emitWebHotkeyState({
          action: 'toggle',
          selectedText: magicRef.current ? scratchpadRef.current.trim() : '',
          isMagicEdit: magicRef.current && scratchpadRef.current.trim().length > 0,
        });
      } else if (!isTyping && (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (settings) {
          const next = getNextVibeMode(settings.defaultVibeMode);
          void window.yapflow.updateSettings({ defaultVibeMode: next });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings]);

  const activeVibe = settings ? VIBE_MODE_MAP[settings.defaultVibeMode] : VIBE_MODE_MAP.yapping;

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const updated = await window.yapflow.updateSettings(patch);
    setSettings(updated);
  };

  const handleSelectVibe = async (vibe: VibeModeId) => {
    await handleUpdateSettings({ defaultVibeMode: vibe });
  };

  const handleSimulateYap = async () => {
    if (!settings || simulating) return;
    setSimulating(true);
    try {
      const res = await window.yapflow.processAudio({
        audioBase64: '',
        mimeType: 'audio/webm',
        vibeMode: settings.defaultVibeMode,
        selectedText: useMagicEdit && scratchpad.trim() ? scratchpad.trim() : undefined,
        durationMs: 3100,
      });
      if (res.ok && res.response) {
        setLastOutput({
          finalText: res.response.result.final_text,
          vibeTag: res.response.result.vibe_tag,
          vibeMode: settings.defaultVibeMode,
          mode: res.response.result.mode,
          latencyMs: res.response.latencyMs,
          isMock: res.response.isMock,
        });
      }
    } finally {
      setSimulating(false);
    }
  };

  const handleLiveMicTrigger = () => {
    emitWebHotkeyState({
      action: 'toggle',
      selectedText: useMagicEdit && scratchpad.trim() ? scratchpad.trim() : '',
      isMagicEdit: useMagicEdit && scratchpad.trim().length > 0,
    });
  };

  const runCmd =
    desktopOs === 'win'
      ? `git clone https://github.com/maittrish/Genz-Wispr-Flow.git\ncd Genz-Wispr-Flow\nnpm install\nnpm run dev`
      : `git clone https://github.com/maittrish/Genz-Wispr-Flow.git\ncd Genz-Wispr-Flow\nnpm install\nnpm run dev`;

  const handleCopyCmd = async () => {
    await window.yapflow.copyText(runCmd);
    setCopiedCmd(true);
    window.setTimeout(() => setCopiedCmd(false), 1600);
  };

  const handleCopyOutput = async () => {
    if (!lastOutput?.finalText) return;
    await window.yapflow.copyText(lastOutput.finalText);
    setCopiedOutput(true);
    window.setTimeout(() => setCopiedOutput(false), 1500);
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-obsidian pb-32 text-zinc-100">
      {/* Dynamic Ambient Orbs */}
      <div
        aria-hidden
        className="pointer-events-none fixed -top-40 left-1/2 h-[540px] w-[760px] -translate-x-1/2 rounded-full opacity-[0.12] blur-[140px] transition-colors duration-700"
        style={{ backgroundColor: activeVibe.accentHex }}
      />
      <div
        aria-hidden
        className="pointer-events-none fixed bottom-0 right-[-120px] h-[420px] w-[420px] rounded-full opacity-[0.07] blur-[130px]"
        style={{ backgroundColor: '#c084fc' }}
      />

      {/* Sticky Glass Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-obsidian/70 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <a href="#top" className="flex items-center gap-2.5">
            <span
              className="h-2.5 w-2.5 rounded-full transition-colors"
              style={{
                backgroundColor: activeVibe.accentHex,
                boxShadow: `0 0 12px ${activeVibe.accentHex}`,
              }}
            />
            <span className="text-base font-bold tracking-tight text-zinc-50">
              yapflow
            </span>
            <span className="hidden rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-zinc-400 sm:inline">
              {settings?.mockMode ? 'demo mode' : 'gemini 2.5 flash'}
            </span>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-medium text-zinc-400 md:flex">
            <a href="#playground" className="transition hover:text-zinc-100">
              try live
            </a>
            <a href="#vibes" className="transition hover:text-zinc-100">
              vibe modes
            </a>
            <a href="#dashboard" className="transition hover:text-zinc-100">
              dashboard
            </a>
            <a href="#desktop" className="transition hover:text-zinc-100">
              desktop app
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="https://github.com/maittrish/Genz-Wispr-Flow"
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-zinc-50 sm:inline-flex"
            >
              github
            </a>
            <button
              type="button"
              onClick={() => {
                setDashTab('settings');
                dashboardRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              {settings?.apiKey ? 'api ready' : 'add api key'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="relative z-10 mx-auto max-w-6xl px-5">
        {/* Hero */}
        <section className="flex flex-col items-center pt-16 pb-12 text-center md:pt-24">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[11px] font-medium text-zinc-300 backdrop-blur-md"
          >
            <Zap className="h-3.5 w-3.5" style={{ color: activeVibe.accentHex }} />
            <span>single-call gemini 2.5 flash · open alternative to wispr flow</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05, type: 'spring', stiffness: 280, damping: 26 }}
            className="max-w-3xl text-4xl font-bold leading-[1.06] tracking-tight text-zinc-50 sm:text-6xl"
          >
            voice dictation that actually passes the{' '}
            <span
              className="transition-colors duration-500"
              style={{ color: activeVibe.accentHex }}
            >
              vibe check.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 }}
            className="mt-5 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base"
          >
            No chained STT → cleanup → formatting APIs. One multimodal call takes your raw audio,
            active Vibe Mode, and highlighted text — and drops ready-to-paste copy straight at your cursor.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18 }}
            className="mt-7 flex flex-wrap items-center justify-center gap-3"
          >
            <button
              type="button"
              onClick={handleLiveMicTrigger}
              className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:brightness-110 active:scale-95"
              style={{
                backgroundColor: activeVibe.accentHex,
                boxShadow: `0 0 28px ${activeVibe.glowRgba}`,
              }}
            >
              <Mic className="h-4 w-4" />
              start yapping
            </button>

            <button
              type="button"
              onClick={() => void handleSimulateYap()}
              disabled={simulating}
              className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-medium text-zinc-100 backdrop-blur-md transition hover:bg-white/10 active:scale-95 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" style={{ color: activeVibe.accentHex }} />
              {simulating ? 'cooking...' : 'simulate instant yap'}
            </button>
          </motion.div>

          <p className="mt-4 font-mono text-[11px] text-zinc-500">
            or hit <kbd className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-zinc-300">Alt+Space</kbd> anywhere on this page · cycle vibes with{' '}
            <kbd className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-zinc-300">Ctrl+Shift+Y</kbd>
          </p>
        </section>

        {/* Interactive Live Playground */}
        <section id="playground" className="scroll-mt-20 pb-16">
          <div
            className="neo-glass relative overflow-hidden rounded-3xl p-5 sm:p-7"
            style={{ borderColor: activeVibe.borderRgba }}
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Wand2 className="h-4 w-4" style={{ color: activeVibe.accentHex }} />
                <h2 className="text-sm font-semibold text-zinc-100">
                  live browser playground
                </h2>
                <span className="rounded-full bg-white/5 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                  runs locally · bring your own key or demo mode
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {VIBE_MODES.map((m) => {
                  const active = settings?.defaultVibeMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void handleSelectVibe(m.id)}
                      className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition"
                      style={{
                        borderColor: active ? m.borderRgba : 'rgba(255,255,255,0.08)',
                        backgroundColor: active ? m.softBgRgba : 'rgba(255,255,255,0.02)',
                        color: active ? m.accentHex : '#a1a1aa',
                      }}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Input / Magic Edit box */}
              <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-black/40 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setUseMagicEdit((v) => !v)}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      useMagicEdit
                        ? 'border-orange-400/40 bg-orange-400/10 text-orange-200'
                        : 'border-white/10 bg-white/5 text-zinc-400'
                    }`}
                  >
                    <Wand2 className="h-3 w-3" />
                    magic edit: {useMagicEdit ? 'on' : 'off'}
                  </button>

                  <div className="flex gap-1.5">
                    {MAGIC_PRESETS.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setScratchpad(MAGIC_PRESETS[i]);
                          setUseMagicEdit(true);
                        }}
                        className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-zinc-400 transition hover:text-zinc-100"
                      >
                        preset {i + 1}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  value={scratchpad}
                  onChange={(e) => setScratchpad(e.target.value)}
                  rows={4}
                  placeholder="Paste stiff text here for Magic Edit, or toggle it off to dictate fresh..."
                  className="w-full flex-1 resize-none bg-transparent text-sm leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
                />

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
                  <button
                    type="button"
                    onClick={handleLiveMicTrigger}
                    className="flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition active:scale-95"
                    style={{ backgroundColor: activeVibe.accentHex }}
                  >
                    <Mic className="h-3.5 w-3.5" />
                    record with mic
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSimulateYap()}
                    disabled={simulating}
                    className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {simulating ? 'cooking...' : 'simulate output'}
                  </button>
                </div>
              </div>

              {/* Structured JSON + Output box */}
              <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-black/40 p-4">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      single-call output payload
                    </span>
                    {lastOutput && (
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-950"
                          style={{ backgroundColor: VIBE_MODE_MAP[lastOutput.vibeMode].accentHex }}
                        >
                          {lastOutput.vibeTag}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {lastOutput.latencyMs}ms
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyOutput()}
                          className="rounded-md border border-white/10 bg-white/5 p-1 text-zinc-300 hover:bg-white/10"
                          title="Copy output"
                        >
                          {copiedOutput ? (
                            <Check className="h-3 w-3 text-lime-300" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {lastOutput ? (
                    <div className="space-y-3">
                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-50">
                        {lastOutput.finalText}
                      </p>
                      <pre className="overflow-x-auto rounded-xl border border-white/[0.06] bg-obsidian/90 p-3 font-mono text-[11px] text-zinc-400">
{JSON.stringify(
  {
    mode: lastOutput.mode,
    final_text: lastOutput.finalText,
    vibe_tag: lastOutput.vibeTag,
  },
  null,
  2
)}
                      </pre>
                    </div>
                  ) : (
                    <div className="flex h-36 flex-col items-center justify-center text-center">
                      <p className="text-xs font-medium text-zinc-400">
                        hit “simulate output” or click the floating pill below
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-zinc-600">
                        results stream directly into history + stats
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Single-Call Architecture Strip */}
        <section className="pb-16">
          <div className="mb-4 flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-300" />
            <h2 className="text-sm font-semibold text-zinc-100">
              one API call per utterance
            </h2>
          </div>

          <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <div className="neo-glass-card rounded-2xl p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                01 · input bundle
              </p>
              <p className="mt-1.5 text-sm font-semibold text-zinc-100">
                audio + vibe + selection
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                compact webm/opus (or 16kHz PCM WAV) + active Vibe Mode + highlighted text + slang dictionary
              </p>
            </div>

            <ArrowRight className="mx-auto hidden h-4 w-4 text-zinc-600 md:block" />

            <div className="neo-glass-card rounded-2xl border-lime-400/25 p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-lime-300">
                02 · single pass
              </p>
              <p className="mt-1.5 font-mono text-sm font-semibold text-zinc-100">
                gemini-2.5-flash
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                <span className="font-mono text-zinc-300">thinkingBudget: 0</span> · strict JSON schema · swappable <span className="font-mono text-zinc-300">transcribeProvider.ts</span> adapter
              </p>
            </div>

            <ArrowRight className="mx-auto hidden h-4 w-4 text-zinc-600 md:block" />

            <div className="neo-glass-card rounded-2xl p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-purple-300">
                03 · paste ready
              </p>
              <p className="mt-1.5 font-mono text-sm font-semibold text-zinc-100">
                {`{ mode, final_text, vibe_tag }`}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                zero quotes, zero preamble, instant clipboard + native paste + reaction pop
              </p>
            </div>
          </div>
        </section>

        {/* 5 Vibe Modes Showcase */}
        <section id="vibes" className="scroll-mt-20 pb-16">
          <div className="mb-5">
            <h2 className="text-xl font-bold tracking-tight text-zinc-50">
              five vibes, zero corporate stiffness
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              click any card to switch the live app & floating pill aura instantly.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {VIBE_MODES.map((m) => {
              const sample = SAMPLE_BEFORE_AFTER[m.id];
              const active = settings?.defaultVibeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void handleSelectVibe(m.id)}
                  className="neo-glass-card group flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5"
                  style={{
                    borderColor: active ? m.borderRgba : 'rgba(255,255,255,0.08)',
                    boxShadow: active ? `0 0 32px -10px ${m.glowRgba}` : undefined,
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor: m.accentHex,
                            boxShadow: `0 0 10px ${m.accentHex}`,
                          }}
                        />
                        <span className="text-sm font-bold text-zinc-100">{m.label}</span>
                      </div>
                      <span
                        className="rounded-full px-2 py-0.5 font-mono text-[10px] font-medium"
                        style={{
                          backgroundColor: m.softBgRgba,
                          color: m.accentHex,
                        }}
                      >
                        {sample.tag}
                      </span>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
                      {m.description}
                    </p>
                  </div>

                  <div className="mt-4 space-y-2 rounded-xl border border-white/[0.06] bg-black/40 p-3">
                    <p className="font-mono text-[10px] text-zinc-500 line-through">
                      {sample.spoken}
                    </p>
                    <p className="whitespace-pre-wrap text-xs font-medium text-zinc-100">
                      {sample.output}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Embedded Live Dashboard */}
        <section id="dashboard" ref={dashboardRef} className="scroll-mt-20 pb-16">
          <div className="neo-glass overflow-hidden rounded-3xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] bg-black/30 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-zinc-100">live dashboard</span>
                <span className="font-mono text-[10px] text-zinc-500">
                  persisted in browser localStorage
                </span>
              </div>

              <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1">
                {(
                  [
                    { id: 'stats', label: 'stats', icon: BarChart3 },
                    { id: 'history', label: 'history', icon: History },
                    { id: 'settings', label: 'settings', icon: Settings },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = dashTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDashTab(item.id)}
                      className={`relative flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                        active ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="web-dash-tab"
                          className="absolute inset-0 rounded-full"
                          style={{ backgroundColor: activeVibe.accentHex }}
                        />
                      )}
                      <Icon className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {!settings ? (
                <p className="py-12 text-center text-xs text-zinc-500">loading...</p>
              ) : dashTab === 'stats' ? (
                <StatsView
                  stats={stats}
                  history={history}
                  settings={settings}
                  onSelectVibe={handleSelectVibe}
                  onOpenSettings={() => setDashTab('settings')}
                />
              ) : dashTab === 'history' ? (
                <HistoryView
                  history={history}
                  onCopy={(text) => window.yapflow.copyText(text)}
                  onDelete={async (id) => {
                    const next = await window.yapflow.deleteHistoryItem(id);
                    setHistory(next);
                    setStats(await window.yapflow.getStats());
                  }}
                  onClearAll={async () => {
                    await window.yapflow.clearHistory();
                    setHistory([]);
                    setStats(await window.yapflow.getStats());
                  }}
                />
              ) : (
                <SettingsView settings={settings} onUpdate={handleUpdateSettings} />
              )}
            </div>
          </div>
        </section>

        {/* Desktop Electron App Section */}
        <section id="desktop" className="scroll-mt-20 pb-12">
          <div className="neo-glass-card rounded-3xl p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-zinc-400">
                  <Terminal className="h-4 w-4 text-lime-300" />
                  <span>full OS-level desktop app included in this repo</span>
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-zinc-50">
                  run yapflow system-wide
                </h2>
                <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-zinc-400">
                  Global hold-to-talk hotkey, transparent always-on-top floating pill, system tray,
                  encrypted keychain API key storage, and native Magic Edit auto-paste across Slack, Notion, VS Code, and any app.
                </p>
              </div>

              <div className="flex rounded-full border border-white/10 bg-black/40 p-1">
                {(['win', 'mac'] as const).map((os) => (
                  <button
                    key={os}
                    type="button"
                    onClick={() => setDesktopOs(os)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      desktopOs === os
                        ? 'bg-white/15 text-zinc-50'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {os === 'win' ? 'Windows' : 'macOS'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative mt-5 rounded-2xl border border-white/10 bg-black/60 p-4">
              <button
                type="button"
                onClick={() => void handleCopyCmd()}
                className="absolute right-3 top-3 flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10"
              >
                {copiedCmd ? (
                  <>
                    <Check className="h-3 w-3 text-lime-300" /> copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> copy
                  </>
                )}
              </button>
              <pre className="overflow-x-auto pr-20 font-mono text-xs leading-6 text-lime-200/90">
                {runCmd}
              </pre>
            </div>

            <p className="mt-3 text-[11px] text-zinc-500">
              {desktopOs === 'win'
                ? 'Windows: zero native C++ rebuilds required — uses a lightweight PowerShell Win32 helper for auto-paste, selection grab, and hold-to-talk.'
                : 'macOS: grant Microphone & Accessibility permission (System Settings → Privacy & Security → Accessibility) for Cmd+C / Cmd+V auto-paste.'}
            </p>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-6 text-[11px] text-zinc-500">
          <span>built by maittrish · yapflow open source</span>
          <span className="font-mono">electron + react + typescript + tailwind + framer motion</span>
        </footer>
      </main>

      {/* Always-on Floating Neo-Glass Pill */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40">
        <FloatingPill />
      </div>
    </div>
  );
}
