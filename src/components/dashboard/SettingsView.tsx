import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Keyboard,
  KeyRound,
  Mic,
  Plus,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { AppSettings, ProviderId, TriggerMode, VibeModeId } from '../../shared/types';
import { VIBE_MODES } from '../../shared/vibes';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => Promise<void>;
}

const HOTKEY_PRESETS = [
  'Alt+Space',
  'Control+Space',
  'Control+Shift+Space',
  'Alt+Shift+Space',
];

const CYCLE_PRESETS = [
  'CommandOrControl+Shift+Y',
  'Alt+Shift+V',
  'Control+Alt+V',
];

export function SettingsView({ settings, onUpdate }: SettingsViewProps) {
  const [apiKeyDraft, setApiKeyDraft] = useState(settings.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [hotkeyDraft, setHotkeyDraft] = useState(settings.hotkey);
  const [newWord, setNewWord] = useState('');
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [platformInfo, setPlatformInfo] = useState<{
    platform: string;
    isMac: boolean;
    isWin: boolean;
    hotkeyRegistered: boolean;
    hotkeyError?: string;
    holdToTalkSupported: boolean;
    apiKeyStoredSecurely: boolean;
  } | null>(null);

  useEffect(() => {
    setApiKeyDraft(settings.apiKey || '');
  }, [settings.apiKey]);

  useEffect(() => {
    setHotkeyDraft(settings.hotkey);
  }, [settings.hotkey]);

  useEffect(() => {
    void window.yapflow.getPlatformInfo().then(setPlatformInfo);
    if (navigator.mediaDevices?.enumerateDevices) {
      void navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          setMics(devices.filter((d) => d.kind === 'audioinput'));
        })
        .catch(() => setMics([]));
    }
  }, [settings.hotkey]);

  const flashSaved = () => {
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1600);
  };

  const handleSaveApiKey = async () => {
    await onUpdate({ apiKey: apiKeyDraft.trim() });
    flashSaved();
  };

  const handleApplyHotkey = async (acc: string) => {
    setHotkeyDraft(acc);
    await onUpdate({ hotkey: acc });
    const info = await window.yapflow.getPlatformInfo();
    setPlatformInfo(info);
    flashSaved();
  };

  const handleAddWord = async () => {
    const cleaned = newWord.trim();
    if (!cleaned) return;
    if (settings.customDictionary.some((w) => w.toLowerCase() === cleaned.toLowerCase())) {
      setNewWord('');
      return;
    }
    await onUpdate({ customDictionary: [...settings.customDictionary, cleaned] });
    setNewWord('');
  };

  const handleRemoveWord = async (word: string) => {
    await onUpdate({
      customDictionary: settings.customDictionary.filter((w) => w !== word),
    });
  };

  return (
    <div className="space-y-5 pb-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">settings</h1>
          <p className="mt-1 text-xs text-zinc-400">
            keys stay local · zero telemetry · customize the vibe
          </p>
        </div>
        {savedFlag && (
          <div className="flex items-center gap-1 rounded-full border border-lime-400/30 bg-lime-400/10 px-2.5 py-1 text-[11px] font-medium text-lime-300">
            <Check className="h-3 w-3" /> saved
          </div>
        )}
      </div>

      {/* API Key & Provider */}
      <section className="neo-glass-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-lime-300" />
            <h2 className="text-sm font-semibold text-zinc-100">
              gemini api & provider
            </h2>
          </div>
          {platformInfo?.apiKeyStoredSecurely && (
            <span className="flex items-center gap-1 text-[10px] text-emerald-400">
              <ShieldCheck className="h-3 w-3" /> OS keychain encrypted
            </span>
          )}
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder="Paste GEMINI_API_KEY (AIza...)"
              className="w-full rounded-xl border border-white/10 bg-black/45 py-2.5 pl-3.5 pr-10 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-white/25 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveApiKey()}
            className="rounded-xl bg-lime-400 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-lime-300 active:scale-95"
          >
            save key
          </button>
        </div>

        {settings.hasEnvKey && !settings.apiKey && (
          <p className="text-[11px] text-emerald-300/90">
            detected <span className="font-mono">GEMINI_API_KEY</span> from your shell environment.
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <ToggleCard
            icon={Sparkles}
            title="demo / mock mode"
            description="simulate responses locally without calling the api"
            checked={settings.mockMode}
            onChange={(checked) => void onUpdate({ mockMode: checked })}
          />

          <div className="flex flex-col justify-center rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
            <label className="text-[11px] font-semibold text-zinc-200">
              transcription provider adapter
            </label>
            <select
              value={settings.provider}
              onChange={(e) =>
                void onUpdate({ provider: e.target.value as ProviderId })
              }
              className="mt-1.5 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 focus:outline-none"
            >
              <option value="gemini-2.5-flash">
                gemini-2.5-flash (single-call · live)
              </option>
              <option value="gemini-transcribe-live-1">
                gemini-transcribe-live-1 (ws stub → flash fallback)
              </option>
            </select>
          </div>
        </div>
      </section>

      {/* Hotkeys & Trigger Mode */}
      <section className="neo-glass-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-cyan-300" />
            <h2 className="text-sm font-semibold text-zinc-100">
              global hotkeys & trigger
            </h2>
          </div>
          {platformInfo && (
            <span
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                platformInfo.hotkeyRegistered
                  ? 'bg-emerald-400/10 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {platformInfo.hotkeyRegistered ? (
                <>
                  <Check className="h-3 w-3" /> bound
                </>
              ) : (
                <>
                  <AlertCircle className="h-3 w-3" /> conflict
                </>
              )}
            </span>
          )}
        </div>

        {platformInfo?.hotkeyError && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            {platformInfo.hotkeyError}
          </p>
        )}

        <div className="space-y-2">
          <label className="text-[11px] font-medium text-zinc-400">
            dictation hotkey (Magic Edit triggers automatically when text is highlighted)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {HOTKEY_PRESETS.map((preset) => {
              const active = settings.hotkey === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void handleApplyHotkey(preset)}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition ${
                    active
                      ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={hotkeyDraft}
              onChange={(e) => setHotkeyDraft(e.target.value)}
              placeholder="Custom Electron accelerator e.g. Control+Alt+Space"
              className="flex-1 rounded-xl border border-white/10 bg-black/45 px-3 py-2 font-mono text-xs text-zinc-200 focus:border-white/25 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleApplyHotkey(hotkeyDraft.trim())}
              className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:bg-white/15"
            >
              apply
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
              trigger mode
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['toggle', 'hold'] as TriggerMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void onUpdate({ triggerMode: mode })}
                  className={`rounded-xl border py-2 text-xs font-medium transition ${
                    settings.triggerMode === mode
                      ? 'border-cyan-400/45 bg-cyan-400/15 text-cyan-200'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {mode === 'toggle' ? 'toggle-to-talk' : 'hold-to-talk'}
                </button>
              ))}
            </div>
            {settings.triggerMode === 'hold' && platformInfo?.isMac && (
              <p className="mt-1.5 text-[10px] text-amber-300/90">
                macOS note: hold-release polling currently runs on Windows; macOS uses tap-to-toggle fallback.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
              cycle vibe hotkey
            </label>
            <select
              value={settings.cycleVibeHotkey}
              onChange={(e) => void onUpdate({ cycleVibeHotkey: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 font-mono text-xs text-zinc-200 focus:outline-none"
            >
              {CYCLE_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Audio & Behavior */}
      <section className="neo-glass-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center gap-2">
          <Mic className="h-4 w-4 text-purple-300" />
          <h2 className="text-sm font-semibold text-zinc-100">audio & behavior</h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
              microphone input
            </label>
            <select
              value={settings.selectedMicId}
              onChange={(e) => void onUpdate({ selectedMicId: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-zinc-200 focus:outline-none"
            >
              <option value="default">system default microphone</option>
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label || `Microphone (${m.deviceId.slice(0, 6)})`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
              default vibe mode
            </label>
            <select
              value={settings.defaultVibeMode}
              onChange={(e) =>
                void onUpdate({ defaultVibeMode: e.target.value as VibeModeId })
              }
              className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-zinc-200 focus:outline-none"
            >
              {VIBE_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.tagline}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <ToggleCard
            icon={Volume2}
            title="micro-sounds"
            description="soft blip on start, airy pop on paste"
            checked={settings.soundEnabled}
            onChange={(checked) => void onUpdate({ soundEnabled: checked })}
          />
          <ToggleCard
            icon={Sparkles}
            title="auto-paste at cursor"
            description="copies & triggers Ctrl/Cmd+V automatically"
            checked={settings.autoPaste}
            onChange={(checked) => void onUpdate({ autoPaste: checked })}
          />
          <ToggleCard
            icon={Eye}
            title="show pill when idle"
            description="keep compact pill anchored bottom-center"
            checked={settings.showPillWhenIdle}
            onChange={(checked) => void onUpdate({ showPillWhenIdle: checked })}
          />
          <ToggleCard
            icon={Mic}
            title="16kHz PCM WAV mode"
            description="use uncompressed wav instead of webm/opus"
            checked={settings.usePcmWav}
            onChange={(checked) => void onUpdate({ usePcmWav: checked })}
          />
        </div>
      </section>

      {/* Custom Slang / Dictionary */}
      <section className="neo-glass-card space-y-3 rounded-2xl p-5">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            custom slang & dictionary
          </h2>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            injected straight into the single-call Gemini system prompt so names, acronyms, and slang never get mangled
          </p>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAddWord();
              }
            }}
            placeholder="add word (e.g. jugaad, Next.js, Maittrish, fr)"
            className="flex-1 rounded-xl border border-white/10 bg-black/45 px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-white/25 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleAddWord()}
            className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:bg-white/15"
          >
            <Plus className="h-3.5 w-3.5" /> add
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {settings.customDictionary.map((word) => (
            <span
              key={word}
              className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-zinc-200"
            >
              {word}
              <button
                type="button"
                onClick={() => void handleRemoveWord(word)}
                className="text-zinc-500 transition hover:text-rose-300"
                title={`Remove ${word}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {settings.customDictionary.length === 0 && (
            <span className="text-[11px] text-zinc-600">no custom words yet</span>
          )}
        </div>
      </section>
    </div>
  );
}

function ToggleCard({
  icon: Icon,
  title,
  description,
  checked,
  onChange,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-left transition hover:bg-white/[0.05]"
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
        <div>
          <p className="text-xs font-medium text-zinc-100">{title}</p>
          <p className="text-[10px] text-zinc-500">{description}</p>
        </div>
      </div>
      <div
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-lime-400' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-zinc-950 shadow transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-0.5'
          }`}
        />
      </div>
    </button>
  );
}
