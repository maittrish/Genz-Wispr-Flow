# yapflow ✦

An open, casual, ultra-fast Gen-Z voice dictation & voice-command desktop utility — built with **Electron + React + TypeScript + Tailwind CSS + Framer Motion**.

Think of it as a snappy, anti-corporate alternative to Wispr Flow powered by a **single Gemini API call per utterance**.

---

## Core Architecture: Single API Call Pipeline

Instead of chaining separate STT → filler-removal → formatting APIs, **yapflow** collapses everything into **one** multimodal call to `gemini-2.5-flash` with `thinkingConfig: { thinkingBudget: 0 }`:

1. **Before recording:** Optionally grabs currently highlighted text in the active app via `Ctrl/Cmd+C` (Magic Edit mode).
2. **During recording:** Captures compact audio (`audio/webm;codecs=opus` at 32 kbps, or optional 16 kHz mono PCM WAV) while driving a live audio-reactive waveform via Web Audio API `AnalyserNode`.
3. **On release/stop:** Sends `{ audio, vibeMode, selectedText, customDictionary }` in **one** `@google/genai` call with a strict JSON schema:
   ```json
   {
     "mode": "dictate" | "edit" | "command",
     "final_text": "string to paste directly at cursor",
     "vibe_tag": "short 1-2 word reaction like 'clean' or 'locked in'"
   }
   ```
4. **Paste:** Copies `final_text` to clipboard, triggers OS paste (`Ctrl/Cmd+V`) without stealing focus, and pops a tiny reaction badge.

### Pluggable Provider Adapter

All model calls live behind `electron/transcribeProvider.ts` (`TranscribeProvider` interface):

- `GeminiFlashSingleCallProvider` — primary `gemini-2.5-flash` single-call pipeline (`thinkingBudget: 0`, structured JSON).
- `GeminiLiveTranscribeProvider` — adapter stub ready to swap in `gemini-transcribe-live-1` WebSocket streaming later without touching the UI or IPC layer.
- `MockTranscribeProvider` — local demo mode so you can test the entire UX, waveform, Magic Edit, history, and stats with no API key.

---

## 5 Vibe Modes

Hover the floating pill or press **`Ctrl/Cmd+Shift+Y`** to cycle modes:

| Mode | Accent | Behavior |
| --- | --- | --- |
| `yapping` | Electric Lime `#b4ff39` | Kills ums/uhs & false starts, keeps casual lowercase energy |
| `lock in` | Cyber Cyan `#22d3ee` | Turns messy rambling into crisp, punchy sentences or clean bullets |
| `hinglish` | Soft Lavender `#c084fc` | Natural English + Hindi code-switching in clean Roman script |
| `prompt` | Warm Coral `#fb7185` | Converts spoken brain-dumps into structured LLM/coding prompts |
| `roast/rewrite` | Solar Amber `#fb923c` | Magic Edit mode — transforms highlighted text from your spoken command |

---

## Live Website / GitHub Pages

`yapflow` also runs directly in any modern browser with **zero backend required** — powered by `src/lib/browserBridge.ts` (persists history/settings in `localStorage`, runs single-call Gemini 2.5 Flash directly with your own key, and includes a full Demo/Mock Mode out of the box).

```bash
# Build static web bundle (./dist)
npm run build:web

# Push to main — .github/workflows/deploy.yml deploys automatically to GitHub Pages
```

After pushing to GitHub, enable **Settings → Pages → Source: GitHub Actions**.

---

## Project Structure

```
yapflow/
├── electron/
│   ├── main.ts                # Windows, tray, global hotkeys, IPC
│   ├── preload.ts             # Safe contextBridge API
│   ├── store.ts               # Local JSON store + safeStorage key encryption
│   ├── autoPaste.ts           # Zero-native-dep selection grab, auto-paste & hold-to-talk
│   ├── tray.ts                # Programmatic PNG tray icon & menu
│   └── transcribeProvider.ts  # Single-call Gemini 2.5 Flash + WS stub + mock mode
├── src/
│   ├── shared/
│   │   ├── types.ts           # Shared IPC & domain types
│   │   ├── vibes.ts           # 5 Vibe Modes metadata & colors
│   │   └── prompts.ts         # Anti-corporate single-call system prompts
│   ├── lib/
│   │   ├── audioRecorder.ts   # MediaRecorder + 16kHz PCM WAV encoder + AnalyserNode
│   │   └── microSounds.ts     # Web Audio API micro-sounds
│   └── components/
│       ├── FloatingPill.tsx
│       ├── AudioWaveform.tsx
│       ├── QuickApiKeyPopover.tsx
│       └── dashboard/
│           ├── Dashboard.tsx
│           ├── StatsView.tsx
│           ├── HistoryView.tsx
│           └── SettingsView.tsx
```

---

## Running on Windows

### Prerequisites
- Node.js 18+ (tested on Node 24)
- npm 9+

### Install & Run (Dev)
```powershell
cd yapflow
npm install
npm run dev
```

### Typecheck & Build
```powershell
npm run build
```

### Package Windows Installer (`.exe`)
```powershell
npm run dist:win
```

### Windows Notes
- **No native C++ rebuilds required:** `electron/autoPaste.ts` uses a lightweight persistent hidden PowerShell helper (`System.Windows.Forms.SendKeys` + Win32 `GetAsyncKeyState`) for instant Magic Edit selection capture, auto-paste (`Ctrl+V`), and **hold-to-talk** key release detection.
- **API Key:** Never hardcoded. Click the key icon on the floating pill or open the **Dashboard → Settings** from the system tray to enter `GEMINI_API_KEY` (encrypted via Windows DPAPI through Electron `safeStorage`), or export it in your shell:
  ```powershell
  $env:GEMINI_API_KEY="AIza..."
  npm run dev
  ```
- **Default Hotkeys:**
  - `Alt+Space` — Start/stop dictation (customizable to `Ctrl+Space`, `Ctrl+Shift+Space`, etc. in Settings)
  - `Ctrl+Shift+Y` — Cycle Vibe Mode
  - `Esc` — Cancel active recording

---

## Running on macOS

### Prerequisites
- Node.js 18+
- Xcode Command Line Tools (only needed if packaging with `electron-builder`)

### Install & Run (Dev)
```bash
cd yapflow
npm install
npm run dev
```

### Optional Environment Variable
```bash
export GEMINI_API_KEY="AIza..."
npm run dev
```

### Package macOS App (`.dmg`)
```bash
npm run dist:mac
```

### Required macOS Permissions (Important!)
1. **Microphone:** macOS will prompt on first recording (*System Settings → Privacy & Security → Microphone*).
2. **Accessibility (for Auto-Paste & Magic Edit):** `yapflow` triggers `Cmd+C` / `Cmd+V` via `osascript` (`System Events`). To allow auto-paste and selection capture:
   - Open **System Settings → Privacy & Security → Accessibility**
   - Enable **Terminal** / **VS Code** (when running in dev) or **yapflow** (when packaged)
   - Without Accessibility permission, `yapflow` safely falls back to copying `final_text` to your clipboard with a crisp toast notification (`copied (allow Accessibility for auto-paste)`).
3. **Hold-to-Talk note:** Electron's built-in `globalShortcut` only fires key-down events cross-platform. Windows uses Win32 `GetAsyncKeyState` for native hold-to-talk; on macOS, yapflow cleanly defaults to toggle-to-talk (tap to start, tap again to stop).

---

## Quick Usage Checklist
1. Launch `npm run dev` — the dark neo-glass pill appears bottom-center and the **yapflow** icon sits in your system tray.
2. Out of the box, **Demo / Mock mode** is enabled so you can immediately click the mic (or hit `Alt+Space`) to preview the waveform, check-pop animation, stats, and history.
3. Click the key icon on the pill (or open **Dashboard → Settings**) to paste your `GEMINI_API_KEY` and flip off demo mode for live single-call Gemini 2.5 Flash dictation.
4. Highlight any text in Slack, Notion, VS Code, or your browser and press `Alt+Space` to trigger **Magic Edit** mode.
