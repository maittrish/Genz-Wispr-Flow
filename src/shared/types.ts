export type VibeModeId =
  | 'yapping'
  | 'lock_in'
  | 'hinglish'
  | 'prompt'
  | 'roast_rewrite';

export type DictationActionMode = 'dictate' | 'edit' | 'command';

export type TriggerMode = 'toggle' | 'hold';

export type PillPhase =
  | 'idle'
  | 'recording'
  | 'processing'
  | 'done'
  | 'error';

export type ProviderId = 'gemini-2.5-flash' | 'gemini-transcribe-live-1';

export interface StructuredTranscriptResult {
  mode: DictationActionMode;
  final_text: string;
  vibe_tag: string;
}

export interface TranscribeRequest {
  audioBase64: string;
  mimeType: string;
  vibeMode: VibeModeId;
  selectedText?: string;
  customDictionary: string[];
  durationMs: number;
  apiKey?: string;
  mockMode: boolean;
}

export interface TranscribeResponse {
  result: StructuredTranscriptResult;
  latencyMs: number;
  provider: ProviderId | 'mock';
  isMock: boolean;
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  mode: DictationActionMode;
  vibeMode: VibeModeId;
  vibeTag: string;
  finalText: string;
  selectedText?: string;
  durationMs: number;
  latencyMs: number;
  wordsCount: number;
  wordsSavedEstimate: number;
  isMock: boolean;
}

export interface AppSettings {
  apiKey: string;
  hasEnvKey?: boolean;
  mockMode: boolean;
  hotkey: string;
  cycleVibeHotkey: string;
  triggerMode: TriggerMode;
  selectedMicId: string;
  defaultVibeMode: VibeModeId;
  customDictionary: string[];
  soundEnabled: boolean;
  autoPaste: boolean;
  showPillWhenIdle: boolean;
  provider: ProviderId;
  usePcmWav: boolean;
}

export interface AppStats {
  yapsToday: number;
  totalYaps: number;
  wordsOutput: number;
  wordsSaved: number;
  timeSavedSeconds: number;
  streakDays: number;
  avgLatencyMs: number;
}

export interface ProcessAudioResult {
  ok: boolean;
  response?: TranscribeResponse;
  entry?: HistoryEntry;
  pasteStatus?: 'pasted' | 'copied_only' | 'skipped';
  pasteMessage?: string;
  error?: string;
}

export interface HotkeyStatePayload {
  action: 'start' | 'stop' | 'cancel' | 'toggle';
  selectedText?: string;
  isMagicEdit?: boolean;
}

export interface YapflowBridge {
  // State & settings
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  getHistory: () => Promise<HistoryEntry[]>;
  deleteHistoryItem: (id: string) => Promise<HistoryEntry[]>;
  clearHistory: () => Promise<void>;
  getStats: () => Promise<AppStats>;
  getPlatformInfo: () => Promise<{
    platform: NodeJS.Platform;
    isMac: boolean;
    isWin: boolean;
    hotkeyRegistered: boolean;
    hotkeyError?: string;
    holdToTalkSupported: boolean;
    autoPasteAvailable: boolean;
    apiKeyStoredSecurely: boolean;
  }>;

  // Core single-call pipeline
  processAudio: (payload: {
    audioBase64: string;
    mimeType: string;
    vibeMode: VibeModeId;
    selectedText?: string;
    durationMs: number;
  }) => Promise<ProcessAudioResult>;

  // Selection capture (for manual trigger from pill)
  captureSelection: () => Promise<string>;
  copyText: (text: string) => Promise<void>;

  // Window controls
  openDashboard: (tab?: 'stats' | 'history' | 'settings') => Promise<void>;
  setPillIgnoreMouseEvents: (ignore: boolean) => void;
  setPillFocusable: (focusable: boolean) => void;
  resizePillWindow: (width: number, height: number) => void;
  hideDashboard: () => void;
  minimizeDashboard: () => void;
  toggleMaximizeDashboard: () => void;
  quitApp: () => void;

  // Events from main process
  onHotkeyState: (callback: (payload: HotkeyStatePayload) => void) => () => void;
  onVibeModeChanged: (callback: (vibe: VibeModeId) => void) => () => void;
  onSettingsChanged: (callback: (settings: AppSettings) => void) => () => void;
  onHistoryUpdated: (callback: (entries: HistoryEntry[]) => void) => () => void;
  onNavigateTab: (callback: (tab: 'stats' | 'history' | 'settings') => void) => () => void;
}

declare global {
  interface Window {
    yapflow: YapflowBridge;
  }
}
