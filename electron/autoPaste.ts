import { clipboard } from 'electron';
import { ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const SENTINEL = '__YAPFLOW_EMPTY_SENTINEL__987234__';

/**
 * Maps an Electron accelerator string (e.g. "Alt+Space", "Control+Shift+Space")
 * to Windows Virtual-Key (VK) codes for hold-to-talk release polling.
 */
function acceleratorToWinVks(accelerator: string): number[] {
  const parts = accelerator
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  const vks: number[] = [];
  for (const part of parts) {
    if (part === 'space') vks.push(0x20);
    else if (part === 'tab') vks.push(0x09);
    else if (part === 'return' || part === 'enter') vks.push(0x0d);
    else if (part === 'escape' || part === 'esc') vks.push(0x1b);
    else if (part === 'capslock') vks.push(0x14);
    else if (part === 'f1') vks.push(0x70);
    else if (part === 'f2') vks.push(0x71);
    else if (part === 'f3') vks.push(0x72);
    else if (part === 'f4') vks.push(0x73);
    else if (part === 'f5') vks.push(0x74);
    else if (part === 'f6') vks.push(0x75);
    else if (part === 'f7') vks.push(0x76);
    else if (part === 'f8') vks.push(0x77);
    else if (part === 'f9') vks.push(0x78);
    else if (part === 'f10') vks.push(0x79);
    else if (part === 'f11') vks.push(0x7a);
    else if (part === 'f12') vks.push(0x7b);
    else if (part === '`') vks.push(0xc0);
    else if (part.length === 1) {
      const code = part.toUpperCase().charCodeAt(0);
      if ((code >= 0x41 && code <= 0x5a) || (code >= 0x30 && code <= 0x39)) {
        vks.push(code);
      }
    }
    // We intentionally watch the non-modifier trigger key for snappy release detection.
  }
  return vks;
}

/**
 * Lightweight zero-native-dependency OS automation helper.
 * - Windows: persistent hidden PowerShell helper for instant ^c, ^v, and GetAsyncKeyState hold-to-talk.
 * - macOS: osascript System Events (requires Accessibility permission for auto-paste / selection).
 * - Linux: xdotool fallback with graceful clipboard-only toast.
 */
class AutoPasteHelper {
  private psWorker: ChildProcessWithoutNullStreams | null = null;
  private psReady = false;
  private psQueue: Array<{
    resolve: (val: string) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];
  private psBuffer = '';
  private holdPollTimer: NodeJS.Timeout | null = null;
  private holdWatchToken = 0;

  readonly isHoldToTalkSupported = process.platform === 'win32';
  readonly autoPasteAvailable =
    process.platform === 'win32' || process.platform === 'darwin' || process.platform === 'linux';

  private ensureWinWorker(): ChildProcessWithoutNullStreams | null {
    if (process.platform !== 'win32') return null;
    if (this.psWorker && !this.psWorker.killed) return this.psWorker;

    try {
      const bootstrap = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class YapKey {
  [DllImport("user32.dll")]
  public static extern short GetAsyncKeyState(int vKey);
}
"@
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Write-Output "READY"
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq "COPY") {
    try {
      [System.Windows.Forms.SendKeys]::SendWait("^c")
      Write-Output "OK"
    } catch { Write-Output "ERR" }
  } elseif ($line -eq "PASTE") {
    try {
      [System.Windows.Forms.SendKeys]::SendWait("^v")
      Write-Output "OK"
    } catch { Write-Output "ERR" }
  } elseif ($line.StartsWith("STATE ")) {
    $vk = [int]($line.Substring(6))
    $down = ([YapKey]::GetAsyncKeyState($vk) -band 0x8000) -ne 0
    if ($down) { Write-Output "DOWN" } else { Write-Output "UP" }
  } elseif ($line -eq "EXIT") {
    break
  }
}
`;

      const worker = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', bootstrap],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );

      this.psBuffer = '';
      this.psReady = false;

      worker.stdout.on('data', (chunk: Buffer) => {
        this.psBuffer += chunk.toString('utf-8');
        const lines = this.psBuffer.split(/\r?\n/);
        this.psBuffer = lines.pop() ?? '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          if (!this.psReady && line === 'READY') {
            this.psReady = true;
            continue;
          }
          const pending = this.psQueue.shift();
          if (pending) {
            clearTimeout(pending.timer);
            pending.resolve(line);
          }
        }
      });

      worker.on('error', () => {
        this.cleanupWinQueue('PowerShell helper unavailable');
        this.psWorker = null;
      });

      worker.on('exit', () => {
        this.cleanupWinQueue('PowerShell helper exited');
        this.psWorker = null;
      });

      this.psWorker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private cleanupWinQueue(reason: string): void {
    while (this.psQueue.length > 0) {
      const pending = this.psQueue.shift()!;
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
  }

  private sendWinCommand(cmd: string, timeoutMs = 1500): Promise<string> {
    const worker = this.ensureWinWorker();
    if (!worker) {
      return Promise.reject(new Error('Windows automation helper unavailable'));
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.psQueue.findIndex((p) => p.timer === timer);
        if (idx >= 0) this.psQueue.splice(idx, 1);
        reject(new Error(`Timeout waiting for ${cmd}`));
      }, timeoutMs);

      this.psQueue.push({ resolve, reject, timer });
      try {
        worker.stdin.write(`${cmd}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.psQueue.pop();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  /** Warm up the PowerShell worker at startup so first paste/copy has minimal latency. */
  warmup(): void {
    if (process.platform === 'win32') {
      this.ensureWinWorker();
    }
  }

  /**
   * Attempts to grab currently selected text in the foreground app via Cmd/Ctrl+C.
   * Restores the previous clipboard contents if nothing new was selected.
   */
  async captureSelection(): Promise<string> {
    const previousText = clipboard.readText();
    clipboard.writeText(SENTINEL);

    try {
      const copied = await this.triggerCopyShortcut();
      if (!copied) {
        clipboard.writeText(previousText);
        return '';
      }

      // Give target app a brief window to populate the clipboard
      let grabbed = SENTINEL;
      for (let i = 0; i < 6; i++) {
        await sleep(32);
        grabbed = clipboard.readText();
        if (grabbed !== SENTINEL) break;
      }

      if (grabbed === SENTINEL) {
        clipboard.writeText(previousText);
        return '';
      }

      // Restore previous clipboard softly only if empty, otherwise keep selection fresh?
      // Restoring previous clipboard prevents overwriting the user's copied item.
      clipboard.writeText(previousText);
      return grabbed.trim();
    } catch {
      clipboard.writeText(previousText);
      return '';
    }
  }

  private async triggerCopyShortcut(): Promise<boolean> {
    try {
      if (process.platform === 'win32') {
        const res = await this.sendWinCommand('COPY', 1200);
        return res === 'OK';
      }
      if (process.platform === 'darwin') {
        await execFileAsync('osascript', [
          '-e',
          'tell application "System Events" to keystroke "c" using command down',
        ]);
        return true;
      }
      await execFileAsync('xdotool', ['key', '--clearmodifiers', 'ctrl+c']);
      return true;
    } catch {
      return false;
    }
  }

  async copyAndPaste(text: string, autoPaste: boolean): Promise<{
    pasteStatus: 'pasted' | 'copied_only' | 'skipped';
    pasteMessage: string;
  }> {
    if (!text) {
      return { pasteStatus: 'skipped', pasteMessage: 'nothing heard' };
    }

    clipboard.writeText(text);

    if (!autoPaste) {
      return { pasteStatus: 'copied_only', pasteMessage: 'copied' };
    }

    // Brief yield so focus stays cleanly in the target editor
    await sleep(45);

    try {
      if (process.platform === 'win32') {
        const res = await this.sendWinCommand('PASTE', 1500);
        if (res === 'OK') {
          return { pasteStatus: 'pasted', pasteMessage: 'pasted' };
        }
        return { pasteStatus: 'copied_only', pasteMessage: 'copied (press Ctrl+V)' };
      }

      if (process.platform === 'darwin') {
        await execFileAsync('osascript', [
          '-e',
          'tell application "System Events" to keystroke "v" using command down',
        ]);
        return { pasteStatus: 'pasted', pasteMessage: 'pasted' };
      }

      await execFileAsync('xdotool', ['key', '--clearmodifiers', 'ctrl+v']);
      return { pasteStatus: 'pasted', pasteMessage: 'pasted' };
    } catch {
      const hint =
        process.platform === 'darwin'
          ? 'copied (allow Accessibility for auto-paste)'
          : 'copied (paste manually)';
      return { pasteStatus: 'copied_only', pasteMessage: hint };
    }
  }

  /**
   * For Hold-to-Talk on Windows: polls the hotkey's main virtual key via GetAsyncKeyState
   * and invokes `onRelease` as soon as the user lets go.
   */
  watchHoldRelease(accelerator: string, onRelease: () => void): void {
    this.stopHoldWatch();
    if (process.platform !== 'win32') return;

    const vks = acceleratorToWinVks(accelerator);
    const primaryVk = vks[0];
    if (!primaryVk) return;

    const token = ++this.holdWatchToken;
    let sawDown = false;
    let polls = 0;

    const poll = async () => {
      if (token !== this.holdWatchToken) return;
      polls += 1;
      try {
        const state = await this.sendWinCommand(`STATE ${primaryVk}`, 500);
        if (token !== this.holdWatchToken) return;
        if (state === 'DOWN') {
          sawDown = true;
        } else if (state === 'UP' && (sawDown || polls >= 4)) {
          this.stopHoldWatch();
          onRelease();
          return;
        }
      } catch {
        // Fallback: stop watching and let user tap hotkey / click stop
        this.stopHoldWatch();
        return;
      }
      this.holdPollTimer = setTimeout(poll, 40);
    };

    this.holdPollTimer = setTimeout(poll, 140);
  }

  stopHoldWatch(): void {
    this.holdWatchToken += 1;
    if (this.holdPollTimer) {
      clearTimeout(this.holdPollTimer);
      this.holdPollTimer = null;
    }
  }

  dispose(): void {
    this.stopHoldWatch();
    if (this.psWorker && !this.psWorker.killed) {
      try {
        this.psWorker.stdin.write('EXIT\n');
        this.psWorker.kill();
      } catch {
        // ignore
      }
    }
    this.psWorker = null;
    this.cleanupWinQueue('Disposed');
  }
}

export const autoPasteHelper = new AutoPasteHelper();
