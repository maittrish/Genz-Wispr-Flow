import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  KeyRound,
  LayoutGrid,
  Loader2,
  Mic,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { AppSettings, PillPhase, VibeModeId } from '../shared/types';
import { VIBE_MODE_MAP, VIBE_MODES } from '../shared/vibes';
import { YapAudioRecorder } from '../lib/audioRecorder';
import { microSounds } from '../lib/microSounds';
import { AudioWaveform } from './AudioWaveform';
import { QuickApiKeyPopover } from './QuickApiKeyPopover';

function formatElapsed(ms: number): string {
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatHotkeyShort(hotkey: string): string {
  return hotkey
    .replace('CommandOrControl', '⌘/Ctrl')
    .replace('Control', 'Ctrl')
    .replace('Space', 'Space');
}

export function FloatingPill() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [vibeMode, setVibeMode] = useState<VibeModeId>('yapping');
  const [phase, setPhase] = useState<PillPhase>('idle');
  const [levels, setLevels] = useState<number[]>(() => Array(18).fill(0.08));
  const [volume, setVolume] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [selectedText, setSelectedText] = useState('');
  const [statusBadge, setStatusBadge] = useState('');
  const [resultSubtext, setResultSubtext] = useState('');
  const [errorText, setErrorText] = useState('');
  const [isHovered, setIsHovered] = useState(false);
  const [showKeyPopover, setShowKeyPopover] = useState(false);

  const recorderRef = useRef(new YapAudioRecorder());
  const timerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const phaseRef = useRef<PillPhase>('idle');
  const settingsRef = useRef<AppSettings | null>(null);
  const vibeRef = useRef<VibeModeId>('yapping');
  const selectedTextRef = useRef('');

  phaseRef.current = phase;
  settingsRef.current = settings;
  vibeRef.current = vibeMode;
  selectedTextRef.current = selectedText;

  const vibe = VIBE_MODE_MAP[vibeMode];
  const needsKeyNotice =
    settings !== null && !settings.apiKey && !settings.hasEnvKey && !settings.mockMode;

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const scheduleIdleReset = useCallback((delayMs = 2100) => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setPhase('idle');
      setStatusBadge('');
      setResultSubtext('');
      setErrorText('');
      setSelectedText('');
      setElapsedMs(0);
    }, delayMs);
  }, []);

  const startRecording = useCallback(
    async (prefilledSelection?: string) => {
      if (phaseRef.current === 'recording' || phaseRef.current === 'processing') return;
      clearTimers();
      setShowKeyPopover(false);
      setErrorText('');
      setStatusBadge('');
      setResultSubtext('');

      const activeSelection = prefilledSelection ?? '';
      setSelectedText(activeSelection);
      selectedTextRef.current = activeSelection;

      const s = settingsRef.current;
      try {
        await recorderRef.current.start({
          deviceId: s?.selectedMicId,
          usePcmWav: s?.usePcmWav,
          barsCount: 18,
          onLevels: (nextLevels, vol) => {
            setLevels(nextLevels);
            setVolume(vol);
          },
        });
        setPhase('recording');
        setElapsedMs(0);
        const startTs = Date.now();
        timerRef.current = window.setInterval(() => {
          setElapsedMs(Date.now() - startTs);
        }, 100);
        microSounds.playStart(s?.soundEnabled ?? true);
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'mic access blocked'
            : 'mic unavailable';
        setErrorText(msg);
        setPhase('error');
        microSounds.playError(s?.soundEnabled ?? true);
        scheduleIdleReset(2600);
      }
    },
    [clearTimers, scheduleIdleReset]
  );

  const stopAndProcess = useCallback(async () => {
    if (phaseRef.current !== 'recording') return;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const s = settingsRef.current;
    setPhase('processing');
    setLevels(Array(18).fill(0.12));
    setVolume(0);

    try {
      const recorded = await recorderRef.current.stop();
      const res = await window.yapflow.processAudio({
        audioBase64: recorded.base64,
        mimeType: recorded.mimeType,
        vibeMode: vibeRef.current,
        selectedText: selectedTextRef.current || undefined,
        durationMs: recorded.durationMs,
      });

      if (!res.ok || !res.response) {
        setErrorText(res.error || 'api hiccup');
        setPhase('error');
        microSounds.playError(s?.soundEnabled ?? true);
        scheduleIdleReset(3200);
        return;
      }

      const { vibe_tag, final_text } = res.response.result;
      setStatusBadge(vibe_tag || (final_text ? 'clean' : 'silence'));
      const modeLabel = res.response.isMock ? 'demo · ' : '';
      const pasteLabel = res.pasteMessage || 'copied';
      const msLabel = `${res.response.latencyMs}ms`;
      setResultSubtext(
        final_text ? `${modeLabel}${pasteLabel} · ${msLabel}` : 'no speech caught'
      );
      setPhase('done');
      microSounds.playDone(s?.soundEnabled ?? true);
      scheduleIdleReset(final_text ? 2000 : 1500);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'failed');
      setPhase('error');
      microSounds.playError(s?.soundEnabled ?? true);
      scheduleIdleReset(2800);
    }
  }, [scheduleIdleReset]);

  const cancelRecording = useCallback(() => {
    clearTimers();
    recorderRef.current.cancel();
    setPhase('idle');
    setElapsedMs(0);
    setSelectedText('');
    setLevels(Array(18).fill(0.08));
    setVolume(0);
    microSounds.playError(settingsRef.current?.soundEnabled ?? true);
  }, [clearTimers]);

  // Initial load + IPC subscriptions
  useEffect(() => {
    let mounted = true;
    void window.yapflow.getSettings().then((s) => {
      if (!mounted) return;
      setSettings(s);
      setVibeMode(s.defaultVibeMode);
    });

    const unsubHotkey = window.yapflow.onHotkeyState((payload) => {
      if (payload.action === 'toggle') {
        if (phaseRef.current === 'recording') {
          void stopAndProcess();
        } else if (phaseRef.current !== 'processing') {
          void startRecording(payload.selectedText ?? '');
        }
      } else if (payload.action === 'start') {
        void startRecording(payload.selectedText ?? '');
      } else if (payload.action === 'stop') {
        void stopAndProcess();
      } else if (payload.action === 'cancel') {
        cancelRecording();
      }
    });

    const unsubVibe = window.yapflow.onVibeModeChanged((nextVibe) => {
      setVibeMode(nextVibe);
      microSounds.playSwitch(settingsRef.current?.soundEnabled ?? true);
    });

    const unsubSettings = window.yapflow.onSettingsChanged((next) => {
      setSettings(next);
    });

    return () => {
      mounted = false;
      clearTimers();
      recorderRef.current.cancel();
      unsubHotkey();
      unsubVibe();
      unsubSettings();
    };
  }, [startRecording, stopAndProcess, cancelRecording, clearTimers]);

  // Escape cancels while recording
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phaseRef.current === 'recording') {
        cancelRecording();
      } else if (e.key === 'Escape' && showKeyPopover) {
        setShowKeyPopover(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelRecording, showKeyPopover]);

  const handleSelectVibe = async (next: VibeModeId) => {
    setVibeMode(next);
    microSounds.playSwitch(settings?.soundEnabled ?? true);
    await window.yapflow.updateSettings({ defaultVibeMode: next });
  };

  const handleMicClick = async () => {
    if (phase === 'recording') {
      await stopAndProcess();
      return;
    }
    if (phase === 'processing') return;
    // Try capturing selection if user clicks manually (Magic Edit support)
    const grabbed = await window.yapflow.captureSelection();
    await startRecording(grabbed);
  };

  const handleSaveSettings = async (patch: Partial<AppSettings>) => {
    const updated = await window.yapflow.updateSettings(patch);
    setSettings(updated);
  };

  const handleEnterPill = () => {
    setIsHovered(true);
    window.yapflow.setPillIgnoreMouseEvents(false);
  };

  const handleLeavePill = () => {
    setIsHovered(false);
    if (!showKeyPopover) {
      window.yapflow.setPillIgnoreMouseEvents(true);
    }
  };

  const showVibeChips =
    !showKeyPopover && (isHovered || phase === 'recording') && phase !== 'processing';

  return (
    <div className="pointer-events-none flex h-full w-full flex-col items-center justify-end pb-3">
      <div
        className="pointer-events-auto flex flex-col items-center"
        onMouseEnter={handleEnterPill}
        onMouseLeave={handleLeavePill}
      >
        {/* Onboarding / Quick API Key Popover */}
        <AnimatePresence>
          {showKeyPopover && settings && (
            <QuickApiKeyPopover
              settings={settings}
              vibe={vibe}
              onSave={handleSaveSettings}
              onClose={() => setShowKeyPopover(false)}
            />
          )}
        </AnimatePresence>

        {/* Magic Edit Selection Context Banner */}
        <AnimatePresence>
          {phase === 'recording' && selectedText && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 450, damping: 28 }}
              className="neo-glass mb-2 flex max-w-[380px] items-center gap-2 rounded-full px-3 py-1 text-[11px]"
              style={{ borderColor: vibe.borderRgba }}
            >
              <Wand2 className="h-3 w-3 shrink-0" style={{ color: vibe.accentHex }} />
              <span className="font-semibold text-zinc-200">magic edit</span>
              <span className="truncate text-zinc-400">“{selectedText}”</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick-Switch Vibe Chips */}
        <AnimatePresence>
          {showVibeChips && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30 }}
              className="mb-2 flex items-center gap-1 rounded-full border border-white/10 bg-[#0d0d14]/85 p-1 backdrop-blur-xl"
            >
              {VIBE_MODES.map((m) => {
                const active = m.id === vibeMode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void handleSelectVibe(m.id)}
                    className="relative rounded-full px-2.5 py-1 text-[11px] font-medium transition active:scale-95"
                    style={{
                      color: active ? '#09090d' : '#a1a1aa',
                    }}
                    title={m.tagline}
                  >
                    {active && (
                      <motion.span
                        layoutId="pill-vibe-active"
                        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                        className="absolute inset-0 rounded-full"
                        style={{
                          backgroundColor: m.accentHex,
                          boxShadow: `0 0 14px ${m.glowRgba}`,
                        }}
                      />
                    )}
                    <span className="relative z-10 whitespace-nowrap">{m.shortLabel}</span>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Ambient glow halo under the main pill */}
        <div className="relative">
          <motion.div
            aria-hidden
            className="pointer-events-none absolute -inset-2 rounded-full blur-2xl"
            animate={{
              opacity:
                phase === 'recording'
                  ? 0.55 + volume * 0.35
                  : phase === 'processing'
                  ? 0.48
                  : phase === 'done'
                  ? 0.5
                  : isHovered
                  ? 0.34
                  : 0.22,
              scale: phase === 'recording' ? 1.03 + volume * 0.08 : 1,
            }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            style={{
              backgroundColor: phase === 'error' ? '#f43f5e' : vibe.accentHex,
            }}
          />

          {/* Main Floating Neo-Glass Pill */}
          <motion.div
            layout
            transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.85 }}
            className="neo-glass relative flex h-[50px] items-center overflow-hidden rounded-full px-2.5 shadow-pill"
            style={{
              borderColor:
                phase === 'error'
                  ? 'rgba(244, 63, 94, 0.5)'
                  : phase === 'recording' || phase === 'done'
                  ? vibe.borderRgba
                  : 'rgba(255, 255, 255, 0.13)',
            }}
          >
            {/* Shimmer overlay while processing single Gemini call */}
            {phase === 'processing' && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
                <div
                  className="animate-shimmer h-full w-1/3 opacity-35 blur-md"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${vibe.accentHex}, transparent)`,
                  }}
                />
              </div>
            )}

            <AnimatePresence mode="popLayout" initial={false}>
              {phase === 'idle' && (
                <motion.div
                  key="idle"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{ duration: 0.16 }}
                  className="flex items-center gap-2 pr-1"
                >
                  {/* Primary Mic Trigger */}
                  <button
                    type="button"
                    onClick={() => void handleMicClick()}
                    className="group relative flex h-9 w-9 items-center justify-center rounded-full transition active:scale-90"
                    style={{
                      backgroundColor: vibe.softBgRgba,
                      color: vibe.accentHex,
                      boxShadow: `inset 0 0 0 1px ${vibe.borderRgba}`,
                    }}
                    title={`Start yapping (${settings?.hotkey ?? 'Alt+Space'})`}
                  >
                    <Mic className="h-4 w-4 transition-transform group-hover:scale-110" />
                  </button>

                  {/* Active Vibe & Hotkey hint */}
                  <button
                    type="button"
                    onClick={() => void handleMicClick()}
                    className="flex flex-col items-start pr-1.5 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: vibe.accentHex,
                          boxShadow: `0 0 6px ${vibe.accentHex}`,
                        }}
                      />
                      <span className="text-xs font-semibold leading-none tracking-tight text-zinc-100">
                        {vibe.label}
                      </span>
                      {(settings?.mockMode || needsKeyNotice) && (
                        <span className="rounded bg-amber-400/15 px-1 py-[1px] font-mono text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                          {settings?.mockMode ? 'demo' : 'no key'}
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 font-mono text-[10px] leading-none text-zinc-500">
                      {formatHotkeyShort(settings?.hotkey ?? 'Alt+Space')}
                    </span>
                  </button>

                  {/* Quick API Key Onboarding Button */}
                  <button
                    type="button"
                    onClick={() => setShowKeyPopover((s) => !s)}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                    title="API key & demo mode"
                  >
                    <KeyRound
                      className="h-3.5 w-3.5"
                      style={{
                        color: needsKeyNotice ? '#fbbf24' : undefined,
                      }}
                    />
                  </button>

                  {/* Open Dashboard Button */}
                  <button
                    type="button"
                    onClick={() => void window.yapflow.openDashboard('stats')}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                    title="Open yapflow dashboard"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              )}

              {phase === 'recording' && (
                <motion.div
                  key="recording"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.16 }}
                  className="flex items-center gap-2.5 px-1"
                >
                  {/* Cancel button */}
                  <button
                    type="button"
                    onClick={cancelRecording}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-zinc-400 transition hover:bg-white/15 hover:text-zinc-100"
                    title="Cancel (Esc)"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>

                  {/* Audio-reactive waveform */}
                  <AudioWaveform
                    levels={levels}
                    volume={volume}
                    accentHex={vibe.accentHex}
                    active={true}
                  />

                  {/* Timer */}
                  <span className="min-w-[34px] text-center font-mono text-[11px] font-medium tabular-nums text-zinc-200">
                    {formatElapsed(elapsedMs)}
                  </span>

                  {/* Stop & send button */}
                  <button
                    type="button"
                    onClick={() => void stopAndProcess()}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-950 transition active:scale-90"
                    style={{
                      backgroundColor: vibe.accentHex,
                      boxShadow: `0 0 16px ${vibe.glowRgba}`,
                    }}
                    title="Done — transcribe & paste"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                </motion.div>
              )}

              {phase === 'processing' && (
                <motion.div
                  key="processing"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  className="flex items-center gap-2.5 px-3"
                >
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    style={{ color: vibe.accentHex }}
                  />
                  <span className="text-xs font-semibold tracking-tight text-zinc-100">
                    {selectedText ? 'rewriting...' : 'cooking...'}
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {vibe.shortLabel}
                  </span>
                </motion.div>
              )}

              {phase === 'done' && (
                <motion.div
                  key="done"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                  className="flex items-center gap-2.5 px-2.5"
                >
                  <motion.div
                    initial={{ scale: 0.4, rotate: -25 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 550, damping: 20 }}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-950"
                    style={{
                      backgroundColor: vibe.accentHex,
                      boxShadow: `0 0 16px ${vibe.glowRgba}`,
                    }}
                  >
                    <Check className="h-4 w-4 stroke-[3]" />
                  </motion.div>
                  <div className="flex flex-col pr-1">
                    <div className="flex items-center gap-1.5">
                      <Sparkles
                        className="h-3 w-3"
                        style={{ color: vibe.accentHex }}
                      />
                      <span className="text-xs font-bold leading-none text-zinc-100">
                        {statusBadge || 'clean'}
                      </span>
                    </div>
                    <span className="mt-0.5 font-mono text-[10px] leading-none text-zinc-400">
                      {resultSubtext}
                    </span>
                  </div>
                </motion.div>
              )}

              {phase === 'error' && (
                <motion.div
                  key="error"
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex items-center gap-2 px-3"
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
                    <X className="h-3.5 w-3.5" />
                  </div>
                  <span className="max-w-[260px] truncate text-xs font-medium text-rose-200">
                    {errorText || 'oops, try again'}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
