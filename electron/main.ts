import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  screen,
  session,
} from 'electron';
import * as crypto from 'node:crypto';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  AppSettings,
  HistoryEntry,
  ProcessAudioResult,
  VibeModeId,
} from '../src/shared/types';
import { getNextVibeMode } from '../src/shared/vibes';
import { autoPasteHelper } from './autoPaste';
import { store } from './store';
import { TrayController } from './tray';
import { resolveTranscribeProvider } from './transcribeProvider';

const isDev = process.env.NODE_ENV === 'development';
const DEV_URL = 'http://localhost:5173';

let pillWindow: BrowserWindow | null = null;
let dashboardWindow: BrowserWindow | null = null;
let isQuitting = false;
let isRecordingActive = false;
let currentVibeMode: VibeModeId = 'yapping';
let hotkeyRegistered = false;
let hotkeyError: string | undefined;

const PILL_DEFAULT_W = 560;
const PILL_DEFAULT_H = 260;

const trayController = new TrayController({
  onOpenDashboard: (tab) => openDashboard(tab),
  onToggleDictation: () => void triggerDictationToggle(),
  onSelectVibe: (vibe) => setActiveVibeMode(vibe),
  onTogglePill: () => togglePillVisibility(),
  onQuit: () => {
    isQuitting = true;
    app.quit();
  },
});

function getAppUrl(hash: 'pill' | 'dashboard'): string {
  if (isDev) {
    return `${DEV_URL}/#${hash}`;
  }
  const filePath = path.join(__dirname, '..', '..', 'dist', 'index.html');
  return `${pathToFileURL(filePath).toString()}#${hash}`;
}

function positionPillBottomCenter(width = PILL_DEFAULT_W, height = PILL_DEFAULT_H): void {
  if (!pillWindow || pillWindow.isDestroyed()) return;
  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint);
  const { x, y, width: workW, height: workH } = display.workArea;
  const posX = Math.round(x + (workW - width) / 2);
  const posY = Math.round(y + workH - height - 10);
  pillWindow.setBounds({ x: posX, y: posY, width, height });
}

function createPillWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: PILL_DEFAULT_W,
    height: PILL_DEFAULT_H,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  // Keep above fullscreen apps / normal overlays without stealing focus
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadURL(getAppUrl('pill'));

  win.once('ready-to-show', () => {
    positionPillBottomCenter();
    const settings = store.getSettings();
    if (settings.showPillWhenIdle) {
      win.showInactive();
    }
  });

  win.on('closed', () => {
    pillWindow = null;
  });

  return win;
}

function createDashboardWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 960,
    height: 670,
    minWidth: 760,
    minHeight: 540,
    backgroundColor: '#09090d',
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadURL(getAppUrl('dashboard'));

  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    dashboardWindow = null;
  });

  return win;
}

function openDashboard(tab?: 'stats' | 'history' | 'settings'): void {
  if (!dashboardWindow || dashboardWindow.isDestroyed()) {
    dashboardWindow = createDashboardWindow();
    dashboardWindow.once('ready-to-show', () => {
      dashboardWindow?.show();
      dashboardWindow?.focus();
      if (tab) {
        dashboardWindow?.webContents.send('yap:navigate-tab', tab);
      }
    });
    return;
  }
  dashboardWindow.show();
  dashboardWindow.focus();
  if (tab) {
    dashboardWindow.webContents.send('yap:navigate-tab', tab);
  }
}

function togglePillVisibility(): void {
  if (!pillWindow || pillWindow.isDestroyed()) {
    pillWindow = createPillWindow();
    return;
  }
  if (pillWindow.isVisible()) {
    pillWindow.hide();
  } else {
    positionPillBottomCenter();
    pillWindow.showInactive();
  }
}

function broadcast(channel: string, payload: unknown): void {
  if (pillWindow && !pillWindow.isDestroyed()) {
    pillWindow.webContents.send(channel, payload);
  }
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send(channel, payload);
  }
}

function setActiveVibeMode(vibe: VibeModeId): void {
  currentVibeMode = vibe;
  store.setDefaultVibeMode(vibe);
  trayController.setActiveVibe(vibe);
  broadcast('yap:vibe-changed', vibe);
  broadcast('yap:settings-changed', store.getSettings());
}

async function triggerDictationToggle(): Promise<void> {
  const settings = store.getSettings();

  if (!pillWindow || pillWindow.isDestroyed()) {
    pillWindow = createPillWindow();
  }

  if (!isRecordingActive) {
    isRecordingActive = true;

    // Grab highlighted text before recording for Magic Edit mode
    let selectedText = '';
    try {
      selectedText = await autoPasteHelper.captureSelection();
    } catch {
      selectedText = '';
    }

    positionPillBottomCenter();
    if (!pillWindow.isVisible()) {
      pillWindow.showInactive();
    }

    pillWindow.webContents.send('yap:hotkey-state', {
      action: 'start',
      selectedText,
      isMagicEdit: selectedText.length > 0,
    });

    if (settings.triggerMode === 'hold' && autoPasteHelper.isHoldToTalkSupported) {
      autoPasteHelper.watchHoldRelease(settings.hotkey, () => {
        if (isRecordingActive) {
          isRecordingActive = false;
          pillWindow?.webContents.send('yap:hotkey-state', { action: 'stop' });
        }
      });
    }
  } else {
    isRecordingActive = false;
    autoPasteHelper.stopHoldWatch();
    pillWindow.webContents.send('yap:hotkey-state', { action: 'stop' });
  }
}

function registerShortcuts(settings: AppSettings): void {
  globalShortcut.unregisterAll();
  hotkeyRegistered = false;
  hotkeyError = undefined;

  if (settings.hotkey) {
    try {
      const ok = globalShortcut.register(settings.hotkey, () => {
        void triggerDictationToggle();
      });
      hotkeyRegistered = ok;
      if (!ok) {
        hotkeyError = `Could not bind "${settings.hotkey}" — another app may be using it.`;
      }
    } catch (err) {
      hotkeyRegistered = false;
      hotkeyError = err instanceof Error ? err.message : 'Invalid hotkey accelerator.';
    }
  }

  if (settings.cycleVibeHotkey && settings.cycleVibeHotkey !== settings.hotkey) {
    try {
      globalShortcut.register(settings.cycleVibeHotkey, () => {
        const next = getNextVibeMode(currentVibeMode);
        setActiveVibeMode(next);
      });
    } catch {
      // Non-fatal if cycle shortcut fails
    }
  }
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function estimateWordsSaved(
  wordsOutput: number,
  durationMs: number,
  selectedText?: string
): number {
  const spokenEstimate = Math.round((Math.max(durationMs, 1200) / 60000) * 145);
  const fillerSaved = Math.max(0, spokenEstimate - wordsOutput);
  const editBonus = selectedText ? Math.max(2, Math.round(countWords(selectedText) * 0.25)) : 0;
  return Math.max(fillerSaved + editBonus, wordsOutput > 0 ? 1 : 0);
}

function setupIpcHandlers(): void {
  ipcMain.handle('yap:get-settings', () => store.getSettings());

  ipcMain.handle('yap:update-settings', (_e, patch: Partial<AppSettings>) => {
    const prev = store.getSettings();
    const updated = store.updateSettings(patch);
    if (patch.defaultVibeMode && patch.defaultVibeMode !== currentVibeMode) {
      currentVibeMode = patch.defaultVibeMode;
      trayController.setActiveVibe(currentVibeMode);
      broadcast('yap:vibe-changed', currentVibeMode);
    }
    if (
      patch.hotkey !== undefined && patch.hotkey !== prev.hotkey ||
      patch.cycleVibeHotkey !== undefined && patch.cycleVibeHotkey !== prev.cycleVibeHotkey
    ) {
      registerShortcuts(updated);
    }
    if (patch.showPillWhenIdle !== undefined && pillWindow && !pillWindow.isDestroyed()) {
      if (patch.showPillWhenIdle) {
        positionPillBottomCenter();
        pillWindow.showInactive();
      } else if (!isRecordingActive) {
        pillWindow.hide();
      }
    }
    broadcast('yap:settings-changed', updated);
    return updated;
  });

  ipcMain.handle('yap:get-history', () => store.getHistory());

  ipcMain.handle('yap:delete-history-item', (_e, id: string) => {
    const next = store.deleteHistoryItem(id);
    broadcast('yap:history-updated', next);
    return next;
  });

  ipcMain.handle('yap:clear-history', () => {
    store.clearHistory();
    broadcast('yap:history-updated', []);
  });

  ipcMain.handle('yap:get-stats', () => store.getStats());

  ipcMain.handle('yap:get-platform-info', () => ({
    platform: process.platform,
    isMac: process.platform === 'darwin',
    isWin: process.platform === 'win32',
    hotkeyRegistered,
    hotkeyError,
    holdToTalkSupported: autoPasteHelper.isHoldToTalkSupported,
    autoPasteAvailable: autoPasteHelper.autoPasteAvailable,
    apiKeyStoredSecurely: store.isEncryptionAvailable(),
  }));

  ipcMain.handle('yap:capture-selection', () => autoPasteHelper.captureSelection());

  ipcMain.handle('yap:copy-text', (_e, text: string) => {
    clipboard.writeText(text);
  });

  ipcMain.handle(
    'yap:process-audio',
    async (
      _e,
      payload: {
        audioBase64: string;
        mimeType: string;
        vibeMode: VibeModeId;
        selectedText?: string;
        durationMs: number;
      }
    ): Promise<ProcessAudioResult> => {
      isRecordingActive = false;
      autoPasteHelper.stopHoldWatch();

      const settings = store.getSettings();
      const effectiveKey = store.getEffectiveApiKey();
      const provider = resolveTranscribeProvider({
        provider: settings.provider,
        mockMode: settings.mockMode,
        hasApiKey: Boolean(effectiveKey),
      });

      try {
        const response = await provider.transcribe({
          audioBase64: payload.audioBase64,
          mimeType: payload.mimeType,
          vibeMode: payload.vibeMode,
          selectedText: payload.selectedText,
          customDictionary: settings.customDictionary,
          durationMs: payload.durationMs,
          apiKey: effectiveKey,
          mockMode: settings.mockMode || !effectiveKey,
        });

        const finalText = response.result.final_text;
        const pasteInfo = await autoPasteHelper.copyAndPaste(finalText, settings.autoPaste);

        let entry: HistoryEntry | undefined;
        if (finalText.trim().length > 0) {
          const wordsCount = countWords(finalText);
          entry = {
            id: crypto.randomUUID(),
            timestamp: Date.now(),
            mode: response.result.mode,
            vibeMode: payload.vibeMode,
            vibeTag: response.result.vibe_tag,
            finalText,
            selectedText: payload.selectedText?.trim() || undefined,
            durationMs: payload.durationMs,
            latencyMs: response.latencyMs,
            wordsCount,
            wordsSavedEstimate: estimateWordsSaved(
              wordsCount,
              payload.durationMs,
              payload.selectedText
            ),
            isMock: response.isMock,
          };
          const updatedHistory = store.addHistoryEntry(entry);
          broadcast('yap:history-updated', updatedHistory);
        }

        if (!settings.showPillWhenIdle && pillWindow && !pillWindow.isDestroyed()) {
          setTimeout(() => {
            if (!isRecordingActive && !store.getSettings().showPillWhenIdle) {
              pillWindow?.hide();
            }
          }, 1600);
        }

        return {
          ok: true,
          response,
          entry,
          pasteStatus: pasteInfo.pasteStatus,
          pasteMessage: pasteInfo.pasteMessage,
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Something went sideways calling Gemini.';
        return {
          ok: false,
          error: message,
        };
      }
    }
  );

  ipcMain.handle('yap:open-dashboard', (_e, tab?: 'stats' | 'history' | 'settings') => {
    openDashboard(tab);
  });

  ipcMain.on('yap:pill-ignore-mouse', (_e, ignore: boolean) => {
    if (pillWindow && !pillWindow.isDestroyed()) {
      pillWindow.setIgnoreMouseEvents(ignore, { forward: true });
    }
  });

  ipcMain.on('yap:pill-focusable', (_e, focusable: boolean) => {
    if (pillWindow && !pillWindow.isDestroyed()) {
      pillWindow.setFocusable(focusable);
      if (focusable) {
        pillWindow.focus();
      }
    }
  });

  ipcMain.on(
    'yap:pill-resize',
    (_e, size: { width: number; height: number }) => {
      positionPillBottomCenter(size.width, size.height);
    }
  );

  ipcMain.on('yap:dashboard-hide', () => dashboardWindow?.hide());
  ipcMain.on('yap:dashboard-minimize', () => dashboardWindow?.minimize());
  ipcMain.on('yap:dashboard-toggle-maximize', () => {
    if (!dashboardWindow) return;
    if (dashboardWindow.isMaximized()) {
      dashboardWindow.unmaximize();
    } else {
      dashboardWindow.maximize();
    }
  });
  ipcMain.on('yap:quit', () => {
    isQuitting = true;
    app.quit();
  });
}

// Single instance guard
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    openDashboard('stats');
  });

  app.whenReady().then(() => {
    // Allow microphone access inside the renderer automatically
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      if (permission === 'media' || permission === 'clipboard-read') {
        callback(true);
      } else {
        callback(false);
      }
    });

    // Apply strict Content-Security-Policy in production builds (keeps Vite HMR working in dev)
    if (!isDev) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data:; media-src 'self' blob:; connect-src 'self' https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com;",
            ],
          },
        });
      });
    }

    const settings = store.getSettings();
    currentVibeMode = settings.defaultVibeMode;

    setupIpcHandlers();
    autoPasteHelper.warmup();
    pillWindow = createPillWindow();
    trayController.init(currentVibeMode);
    registerShortcuts(settings);

    screen.on('display-metrics-changed', () => {
      positionPillBottomCenter();
    });

    app.on('activate', () => {
      if (!dashboardWindow) {
        openDashboard('stats');
      } else {
        dashboardWindow.show();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    autoPasteHelper.dispose();
    trayController.dispose();
  });

  app.on('window-all-closed', () => {
    // Keep alive in system tray on Windows/Linux/macOS
  });
}
