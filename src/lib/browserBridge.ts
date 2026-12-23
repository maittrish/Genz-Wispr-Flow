import {
  AppSettings,
  AppStats,
  HistoryEntry,
  HotkeyStatePayload,
  ProcessAudioResult,
  VibeModeId,
  YapflowBridge,
} from '../shared/types';
import { runBrowserTranscribe } from './mockClient';

const SETTINGS_KEY = 'yapflow_web_settings_v1';
const HISTORY_KEY = 'yapflow_web_history_v1';

const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  hasEnvKey: false,
  mockMode: true,
  hotkey: 'Alt+Space',
  cycleVibeHotkey: 'Ctrl+Shift+Y',
  triggerMode: 'toggle',
  selectedMicId: 'default',
  defaultVibeMode: 'yapping',
  customDictionary: ['yapflow', 'rizz', 'lowkey', 'fr', 'ngl', 'yaar', 'jugaad'],
  soundEnabled: true,
  autoPaste: true,
  showPillWhenIdle: true,
  provider: 'gemini-2.5-flash',
  usePcmWav: false,
};

function makeStarterHistory(): HistoryEntry[] {
  const now = Date.now();
  return [
    {
      id: 'seed-1',
      timestamp: now - 1000 * 60 * 14,
      mode: 'dictate',
      vibeMode: 'yapping',
      vibeTag: 'clean yap',
      finalText:
        'yo just shipped the new floating pill waveform and ngl the electric lime glow hits way harder than i expected',
      durationMs: 4900,
      latencyMs: 520,
      wordsCount: 20,
      wordsSavedEstimate: 7,
      isMock: true,
    },
    {
      id: 'seed-2',
      timestamp: now - 1000 * 60 * 52,
      mode: 'edit',
      vibeMode: 'roast_rewrite',
      vibeTag: 'de-roboted',
      selectedText:
        'I hope this email finds you well. Kindly review the attached document at your earliest convenience.',
      finalText: 'quick heads up — dropped the doc below, lmk what you think whenever you get a sec.',
      durationMs: 2800,
      latencyMs: 480,
      wordsCount: 16,
      wordsSavedEstimate: 6,
      isMock: true,
    },
    {
      id: 'seed-3',
      timestamp: now - 1000 * 60 * 60 * 3,
      mode: 'dictate',
      vibeMode: 'hinglish',
      vibeTag: 'ekdum clean',
      finalText:
        'bhai scene ekdum sorted hai, single API call se latency half ho gayi — zero lag proper vibes',
      durationMs: 4200,
      latencyMs: 540,
      wordsCount: 17,
      wordsSavedEstimate: 5,
      isMock: true,
    },
  ];
}

function toDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

type ListenerMap = {
  hotkeyState: Set<(p: HotkeyStatePayload) => void>;
  vibeChanged: Set<(v: VibeModeId) => void>;
  settingsChanged: Set<(s: AppSettings) => void>;
  historyUpdated: Set<(h: HistoryEntry[]) => void>;
  navigateTab: Set<(t: 'stats' | 'history' | 'settings') => void>;
};

export type BrowserOutputHook = (payload: {
  finalText: string;
  vibeTag: string;
  vibeMode: VibeModeId;
  mode: 'dictate' | 'edit' | 'command';
  latencyMs: number;
  isMock: boolean;
}) => void;

const listeners: ListenerMap = {
  hotkeyState: new Set(),
  vibeChanged: new Set(),
  settingsChanged: new Set(),
  historyUpdated: new Set(),
  navigateTab: new Set(),
};

let activeSelectionGetter: (() => string) | null = null;
let activeOutputHook: BrowserOutputHook | null = null;
let activeScrollToDashboard: ((tab?: 'stats' | 'history' | 'settings') => void) | null = null;

export function registerWebScratchpadHooks(hooks: {
  getSelection: () => string;
  onOutput: BrowserOutputHook;
  onNavigateDashboard: (tab?: 'stats' | 'history' | 'settings') => void;
}): () => void {
  activeSelectionGetter = hooks.getSelection;
  activeOutputHook = hooks.onOutput;
  activeScrollToDashboard = hooks.onNavigateDashboard;
  return () => {
    activeSelectionGetter = null;
    activeOutputHook = null;
    activeScrollToDashboard = null;
  };
}

export function emitWebHotkeyState(payload: HotkeyStatePayload): void {
  listeners.hotkeyState.forEach((cb) => cb(payload));
}

function readSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(next: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

function readHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) {
      const seeded = makeStarterHistory();
      localStorage.setItem(HISTORY_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {
    // ignore
  }
}

function computeStats(entries: HistoryEntry[]): AppStats {
  const now = new Date();
  const todayKey = toDayKey(now.getTime());
  let yapsToday = 0;
  let wordsOutput = 0;
  let wordsSaved = 0;
  let latencySum = 0;
  const activeDays = new Set<string>();

  for (const e of entries) {
    const day = toDayKey(e.timestamp);
    activeDays.add(day);
    if (day === todayKey) yapsToday += 1;
    wordsOutput += e.wordsCount;
    wordsSaved += e.wordsSavedEstimate;
    latencySum += e.latencyMs;
  }

  const typingSec = (wordsOutput / 40) * 60;
  const speakingSec = (wordsOutput / 140) * 60;
  const timeSavedSeconds = Math.max(0, Math.round(typingSec - speakingSec + wordsSaved * 0.45));

  let streakDays = 0;
  const cursor = new Date(now);
  cursor.setHours(0, 0, 0, 0);
  if (!activeDays.has(toDayKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDays.has(toDayKey(cursor.getTime()))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    yapsToday,
    totalYaps: entries.length,
    wordsOutput,
    wordsSaved,
    timeSavedSeconds,
    streakDays,
    avgLatencyMs: entries.length > 0 ? Math.round(latencySum / entries.length) : 0,
  };
}

export function createBrowserBridge(): YapflowBridge {
  return {
    getSettings: async () => readSettings(),
    updateSettings: async (patch) => {
      const prev = readSettings();
      const next: AppSettings = { ...prev, ...patch };
      if (typeof patch.apiKey === 'string' && patch.apiKey.trim().length > 10 && patch.mockMode === undefined) {
        next.mockMode = false;
      }
      saveSettings(next);
      if (patch.defaultVibeMode && patch.defaultVibeMode !== prev.defaultVibeMode) {
        listeners.vibeChanged.forEach((cb) => cb(patch.defaultVibeMode!));
      }
      listeners.settingsChanged.forEach((cb) => cb(next));
      return next;
    },
    getHistory: async () => readHistory(),
    deleteHistoryItem: async (id) => {
      const next = readHistory().filter((e) => e.id !== id);
      saveHistory(next);
      listeners.historyUpdated.forEach((cb) => cb(next));
      return next;
    },
    clearHistory: async () => {
      saveHistory([]);
      listeners.historyUpdated.forEach((cb) => cb([]));
    },
    getStats: async () => computeStats(readHistory()),
    getPlatformInfo: async () => ({
      platform: 'win32',
      isMac: /Mac|iPhone|iPad/i.test(navigator.userAgent),
      isWin: /Win/i.test(navigator.userAgent),
      hotkeyRegistered: true,
      holdToTalkSupported: false,
      autoPasteAvailable: true,
      apiKeyStoredSecurely: false,
    }),

    processAudio: async (payload): Promise<ProcessAudioResult> => {
      const settings = readSettings();
      try {
        const response = await runBrowserTranscribe({
          audioBase64: payload.audioBase64,
          mimeType: payload.mimeType,
          vibeMode: payload.vibeMode,
          selectedText: payload.selectedText,
          customDictionary: settings.customDictionary,
          durationMs: payload.durationMs,
          apiKey: settings.apiKey,
          mockMode: settings.mockMode || !settings.apiKey.trim(),
        });

        const finalText = response.result.final_text;
        let pasteMessage = 'copied';
        if (finalText) {
          try {
            await navigator.clipboard.writeText(finalText);
            pasteMessage = activeOutputHook ? 'applied + copied' : 'copied';
          } catch {
            pasteMessage = activeOutputHook ? 'applied' : 'ready';
          }
          activeOutputHook?.({
            finalText,
            vibeTag: response.result.vibe_tag,
            vibeMode: payload.vibeMode,
            mode: response.result.mode,
            latencyMs: response.latencyMs,
            isMock: response.isMock,
          });
        }

        let entry: HistoryEntry | undefined;
        if (finalText.trim().length > 0) {
          const wordsCount = countWords(finalText);
          const spokenEst = Math.round((Math.max(payload.durationMs, 1200) / 60000) * 145);
          const fillerSaved = Math.max(0, spokenEst - wordsCount);
          const editBonus = payload.selectedText
            ? Math.max(2, Math.round(countWords(payload.selectedText) * 0.25))
            : 0;
          entry = {
            id:
              typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `yap-${Date.now()}`,
            timestamp: Date.now(),
            mode: response.result.mode,
            vibeMode: payload.vibeMode,
            vibeTag: response.result.vibe_tag,
            finalText,
            selectedText: payload.selectedText?.trim() || undefined,
            durationMs: payload.durationMs,
            latencyMs: response.latencyMs,
            wordsCount,
            wordsSavedEstimate: Math.max(fillerSaved + editBonus, 1),
            isMock: response.isMock,
          };
          const nextHistory = [entry, ...readHistory()].slice(0, 200);
          saveHistory(nextHistory);
          listeners.historyUpdated.forEach((cb) => cb(nextHistory));
        }

        return {
          ok: true,
          response,
          entry,
          pasteStatus: finalText ? 'copied_only' : 'skipped',
          pasteMessage,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Something went sideways.',
        };
      }
    },

    captureSelection: async () => {
      const browserSelection = window.getSelection?.()?.toString().trim() ?? '';
      if (browserSelection) return browserSelection;
      return activeSelectionGetter?.() ?? '';
    },
    copyText: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // Fallback copy for restricted contexts
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    },

    openDashboard: async (tab) => {
      if (tab) {
        listeners.navigateTab.forEach((cb) => cb(tab));
      }
      activeScrollToDashboard?.(tab);
    },
    setPillIgnoreMouseEvents: () => {},
    setPillFocusable: () => {},
    resizePillWindow: () => {},
    hideDashboard: () => {},
    minimizeDashboard: () => {},
    toggleMaximizeDashboard: () => {},
    quitApp: () => {},

    onHotkeyState: (cb) => {
      listeners.hotkeyState.add(cb);
      return () => listeners.hotkeyState.delete(cb);
    },
    onVibeModeChanged: (cb) => {
      listeners.vibeChanged.add(cb);
      return () => listeners.vibeChanged.delete(cb);
    },
    onSettingsChanged: (cb) => {
      listeners.settingsChanged.add(cb);
      return () => listeners.settingsChanged.delete(cb);
    },
    onHistoryUpdated: (cb) => {
      listeners.historyUpdated.add(cb);
      return () => listeners.historyUpdated.delete(cb);
    },
    onNavigateTab: (cb) => {
      listeners.navigateTab.add(cb);
      return () => listeners.navigateTab.delete(cb);
    },
  };
}

export function ensureYapflowBridge(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.yapflow) return false; // running inside Electron
  window.yapflow = createBrowserBridge();
  return true; // running as web app
}
