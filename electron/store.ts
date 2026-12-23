import { app, safeStorage } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { AppSettings, AppStats, HistoryEntry, VibeModeId } from '../src/shared/types';

interface PersistedData {
  settings: Omit<AppSettings, 'apiKey' | 'hasEnvKey'> & {
    encryptedApiKey?: string;
    plainApiKey?: string;
  };
  history: HistoryEntry[];
}

const MAX_HISTORY = 200;

function getDefaultHotkey(): string {
  return process.platform === 'darwin' ? 'Alt+Space' : 'Alt+Space';
}

function getDefaultSettings(): Omit<AppSettings, 'apiKey' | 'hasEnvKey'> {
  return {
    mockMode: true,
    hotkey: getDefaultHotkey(),
    cycleVibeHotkey: 'CommandOrControl+Shift+Y',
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
}

class LocalStore {
  private filePath = '';
  private data: PersistedData = {
    settings: getDefaultSettings(),
    history: [],
  };
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.filePath = path.join(app.getPath('userData'), 'yapflow-data.json');
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedData>;
        this.data = {
          settings: {
            ...getDefaultSettings(),
            ...(parsed.settings ?? {}),
          },
          history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
        };
      }
    } catch {
      this.data = {
        settings: getDefaultSettings(),
        history: [],
      };
    }
    this.loaded = true;
  }

  private persist(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('[yapflow store] Failed to save:', err);
    }
  }

  isEncryptionAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  getApiKey(): string {
    this.ensureLoaded();
    const { encryptedApiKey, plainApiKey } = this.data.settings;
    if (encryptedApiKey && this.isEncryptionAvailable()) {
      try {
        return safeStorage.decryptString(Buffer.from(encryptedApiKey, 'base64'));
      } catch {
        return '';
      }
    }
    if (plainApiKey) return plainApiKey;
    return '';
  }

  getEffectiveApiKey(): string {
    return this.getApiKey().trim() || process.env.GEMINI_API_KEY?.trim() || '';
  }

  getSettings(): AppSettings {
    this.ensureLoaded();
    const { encryptedApiKey: _e, plainApiKey: _p, ...rest } = this.data.settings;
    const storedKey = this.getApiKey();
    const hasEnvKey = Boolean(process.env.GEMINI_API_KEY?.trim());
    return {
      ...rest,
      apiKey: storedKey,
      hasEnvKey,
    };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.ensureLoaded();
    const { apiKey, hasEnvKey: _h, ...rest } = patch;
    this.data.settings = {
      ...this.data.settings,
      ...rest,
    };

    if (typeof apiKey === 'string') {
      const trimmed = apiKey.trim();
      if (!trimmed) {
        delete this.data.settings.encryptedApiKey;
        delete this.data.settings.plainApiKey;
      } else if (this.isEncryptionAvailable()) {
        this.data.settings.encryptedApiKey = safeStorage
          .encryptString(trimmed)
          .toString('base64');
        delete this.data.settings.plainApiKey;
      } else {
        this.data.settings.plainApiKey = trimmed;
        delete this.data.settings.encryptedApiKey;
      }
    }

    // Automatically turn off mock mode if user enters a real key for the first time
    if (
      typeof apiKey === 'string' &&
      apiKey.trim().length > 10 &&
      patch.mockMode === undefined
    ) {
      this.data.settings.mockMode = false;
    }

    this.persist();
    return this.getSettings();
  }

  setDefaultVibeMode(vibe: VibeModeId): AppSettings {
    return this.updateSettings({ defaultVibeMode: vibe });
  }

  getHistory(): HistoryEntry[] {
    this.ensureLoaded();
    return [...this.data.history];
  }

  addHistoryEntry(entry: HistoryEntry): HistoryEntry[] {
    this.ensureLoaded();
    this.data.history = [entry, ...this.data.history].slice(0, MAX_HISTORY);
    this.persist();
    return this.getHistory();
  }

  deleteHistoryItem(id: string): HistoryEntry[] {
    this.ensureLoaded();
    this.data.history = this.data.history.filter((e) => e.id !== id);
    this.persist();
    return this.getHistory();
  }

  clearHistory(): void {
    this.ensureLoaded();
    this.data.history = [];
    this.persist();
  }

  getStats(): AppStats {
    this.ensureLoaded();
    const entries = this.data.history;
    const now = new Date();
    const todayKey = toDayKey(now.getTime());

    let yapsToday = 0;
    let wordsOutput = 0;
    let wordsSaved = 0;
    let latencySum = 0;
    const activeDays = new Set<string>();

    for (const entry of entries) {
      const day = toDayKey(entry.timestamp);
      activeDays.add(day);
      if (day === todayKey) yapsToday += 1;
      wordsOutput += entry.wordsCount;
      wordsSaved += entry.wordsSavedEstimate;
      latencySum += entry.latencyMs;
    }

    // Estimate time saved: typing at 40 WPM vs dictating at 140 WPM + saved filler words
    const typingSeconds = (wordsOutput / 40) * 60;
    const speakingSeconds = (wordsOutput / 140) * 60;
    const editBonusSeconds = wordsSaved * 0.45;
    const timeSavedSeconds = Math.max(
      0,
      Math.round(typingSeconds - speakingSeconds + editBonusSeconds)
    );

    // Consecutive daily streak ending today (or yesterday if not yapped yet today)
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
}

function toDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const store = new LocalStore();
