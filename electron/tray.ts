import { Menu, NativeImage, Tray, nativeImage } from 'electron';
import * as zlib from 'node:zlib';
import { VibeModeId } from '../src/shared/types';
import { VIBE_MODES } from '../src/shared/vibes';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Generates a crisp 32x32 PNG tray icon with an obsidian badge and glowing vibe orb.
 * Zero external image dependencies so packaging works on Windows & macOS instantly.
 */
function buildTrayIcon(accentHex: string): NativeImage {
  const size = 32;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const [ar, ag, ab] = hexToRgb(accentHex);

  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // PNG filter byte
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (dist <= 14.5) {
        // Dark obsidian disc
        r = 12;
        g = 12;
        b = 18;
        a = dist > 13.5 ? Math.round((14.5 - dist) * 255) : 255;

        // Subtle glowing ring
        if (dist > 10.5 && dist <= 13.8) {
          const glow = Math.max(0, 1 - Math.abs(dist - 12.2) / 1.8);
          r = Math.round(r + (ar - r) * glow * 0.55);
          g = Math.round(g + (ag - g) * glow * 0.55);
          b = Math.round(b + (ab - b) * glow * 0.55);
        }

        // Waveform bars inside icon
        const barX = [10, 16, 22];
        const barH = [5.5, 9.5, 6.5];
        for (let i = 0; i < barX.length; i++) {
          if (Math.abs(x - barX[i]) <= 1.35 && Math.abs(y - cy) <= barH[i] / 2) {
            r = ar;
            g = ag;
            b = ab;
            a = 255;
          }
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  const img = nativeImage.createFromBuffer(png);
  return img.resize({ width: 16, height: 16 });
}

export interface TrayCallbacks {
  onOpenDashboard: (tab?: 'stats' | 'history' | 'settings') => void;
  onToggleDictation: () => void;
  onSelectVibe: (vibe: VibeModeId) => void;
  onTogglePill: () => void;
  onQuit: () => void;
}

export class TrayController {
  private tray: Tray | null = null;
  private activeVibe: VibeModeId = 'yapping';
  private callbacks: TrayCallbacks;

  constructor(callbacks: TrayCallbacks) {
    this.callbacks = callbacks;
  }

  init(initialVibe: VibeModeId): void {
    this.activeVibe = initialVibe;
    const vibe = VIBE_MODES.find((v) => v.id === initialVibe) ?? VIBE_MODES[0];
    this.tray = new Tray(buildTrayIcon(vibe.accentHex));
    this.tray.setToolTip('yapflow — voice dictation');
    this.tray.on('click', () => {
      this.callbacks.onOpenDashboard('stats');
    });
    this.tray.on('double-click', () => {
      this.callbacks.onOpenDashboard('stats');
    });
    this.rebuildMenu();
  }

  setActiveVibe(vibeId: VibeModeId): void {
    this.activeVibe = vibeId;
    if (!this.tray) return;
    const vibe = VIBE_MODES.find((v) => v.id === vibeId) ?? VIBE_MODES[0];
    this.tray.setImage(buildTrayIcon(vibe.accentHex));
    this.rebuildMenu();
  }

  private rebuildMenu(): void {
    if (!this.tray) return;
    const menu = Menu.buildFromTemplate([
      {
        label: 'yapflow',
        enabled: false,
      },
      { type: 'separator' },
      {
        label: 'Start / Stop Yap',
        click: () => this.callbacks.onToggleDictation(),
      },
      {
        label: 'Vibe Mode',
        submenu: VIBE_MODES.map((m) => ({
          label: `${m.label} — ${m.tagline}`,
          type: 'radio' as const,
          checked: m.id === this.activeVibe,
          click: () => this.callbacks.onSelectVibe(m.id),
        })),
      },
      { type: 'separator' },
      {
        label: 'Open Dashboard',
        click: () => this.callbacks.onOpenDashboard('stats'),
      },
      {
        label: 'History',
        click: () => this.callbacks.onOpenDashboard('history'),
      },
      {
        label: 'Settings',
        click: () => this.callbacks.onOpenDashboard('settings'),
      },
      {
        label: 'Toggle Floating Pill',
        click: () => this.callbacks.onTogglePill(),
      },
      { type: 'separator' },
      {
        label: 'Quit yapflow',
        click: () => this.callbacks.onQuit(),
      },
    ]);
    this.tray.setContextMenu(menu);
  }

  dispose(): void {
    this.tray?.destroy();
    this.tray = null;
  }
}
