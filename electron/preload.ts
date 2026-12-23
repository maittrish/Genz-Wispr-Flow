import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  HistoryEntry,
  HotkeyStatePayload,
  VibeModeId,
  YapflowBridge,
} from '../src/shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, data: T) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const bridge: YapflowBridge = {
  getSettings: () => ipcRenderer.invoke('yap:get-settings'),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('yap:update-settings', patch),
  getHistory: () => ipcRenderer.invoke('yap:get-history'),
  deleteHistoryItem: (id: string) => ipcRenderer.invoke('yap:delete-history-item', id),
  clearHistory: () => ipcRenderer.invoke('yap:clear-history'),
  getStats: () => ipcRenderer.invoke('yap:get-stats'),
  getPlatformInfo: () => ipcRenderer.invoke('yap:get-platform-info'),

  processAudio: (payload) => ipcRenderer.invoke('yap:process-audio', payload),
  captureSelection: () => ipcRenderer.invoke('yap:capture-selection'),
  copyText: (text: string) => ipcRenderer.invoke('yap:copy-text', text),

  openDashboard: (tab) => ipcRenderer.invoke('yap:open-dashboard', tab),
  setPillIgnoreMouseEvents: (ignore: boolean) =>
    ipcRenderer.send('yap:pill-ignore-mouse', ignore),
  setPillFocusable: (focusable: boolean) =>
    ipcRenderer.send('yap:pill-focusable', focusable),
  resizePillWindow: (width: number, height: number) =>
    ipcRenderer.send('yap:pill-resize', { width, height }),
  hideDashboard: () => ipcRenderer.send('yap:dashboard-hide'),
  minimizeDashboard: () => ipcRenderer.send('yap:dashboard-minimize'),
  toggleMaximizeDashboard: () => ipcRenderer.send('yap:dashboard-toggle-maximize'),
  quitApp: () => ipcRenderer.send('yap:quit'),

  onHotkeyState: (cb) => subscribe<HotkeyStatePayload>('yap:hotkey-state', cb),
  onVibeModeChanged: (cb) => subscribe<VibeModeId>('yap:vibe-changed', cb),
  onSettingsChanged: (cb) => subscribe<AppSettings>('yap:settings-changed', cb),
  onHistoryUpdated: (cb) => subscribe<HistoryEntry[]>('yap:history-updated', cb),
  onNavigateTab: (cb) =>
    subscribe<'stats' | 'history' | 'settings'>('yap:navigate-tab', cb),
};

contextBridge.exposeInMainWorld('yapflow', bridge);
