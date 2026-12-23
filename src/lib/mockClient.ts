import { GoogleGenAI, Type } from '@google/genai';
import {
  DictationActionMode,
  StructuredTranscriptResult,
  TranscribeRequest,
  TranscribeResponse,
  VibeModeId,
} from '../shared/types';
import {
  buildSingleCallSystemPrompt,
  buildUserInstructionText,
} from '../shared/prompts';
import { VIBE_MODE_MAP } from '../shared/vibes';

function normalizeAudioMimeType(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase();
  if (!base) return 'audio/webm';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a') return 'audio/mp4';
  return base;
}

function sanitizeResult(
  raw: Partial<StructuredTranscriptResult>,
  fallbackMode: DictationActionMode,
  vibeMode: VibeModeId
): StructuredTranscriptResult {
  const validModes: DictationActionMode[] = ['dictate', 'edit', 'command'];
  const mode = validModes.includes(raw.mode as DictationActionMode)
    ? (raw.mode as DictationActionMode)
    : fallbackMode;

  let finalText = typeof raw.final_text === 'string' ? raw.final_text.trim() : '';
  if (
    finalText.length >= 2 &&
    ((finalText.startsWith('"') && finalText.endsWith('"') && !finalText.slice(1, -1).includes('"')) ||
      (finalText.startsWith('“') && finalText.endsWith('”')))
  ) {
    finalText = finalText.slice(1, -1).trim();
  }

  const defaultTag = VIBE_MODE_MAP[vibeMode].defaultTags[0] || 'clean';
  const vibeTag =
    typeof raw.vibe_tag === 'string' && raw.vibe_tag.trim().length > 0
      ? raw.vibe_tag.trim().toLowerCase().slice(0, 22)
      : finalText.length === 0
      ? 'silence'
      : defaultTag;

  return { mode, final_text: finalText, vibe_tag: vibeTag };
}

export async function runBrowserTranscribe(
  request: TranscribeRequest
): Promise<TranscribeResponse> {
  const startedAt = Date.now();
  const apiKey = request.apiKey?.trim() || '';

  if (request.mockMode || !apiKey) {
    await new Promise((resolve) => setTimeout(resolve, 440 + Math.floor(Math.random() * 240)));
    return buildMockResponse(request, Date.now() - startedAt);
  }

  const hasSelectedText = Boolean(request.selectedText && request.selectedText.trim().length > 0);
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: normalizeAudioMimeType(request.mimeType),
              data: request.audioBase64,
            },
          },
          { text: buildUserInstructionText(request.selectedText) },
        ],
      },
    ],
    config: {
      systemInstruction: buildSingleCallSystemPrompt(
        request.vibeMode,
        request.customDictionary,
        hasSelectedText
      ),
      temperature: request.vibeMode === 'roast_rewrite' ? 0.5 : 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          mode: {
            type: Type.STRING,
            enum: ['dictate', 'edit', 'command'],
          },
          final_text: { type: Type.STRING },
          vibe_tag: { type: Type.STRING },
        },
        required: ['mode', 'final_text', 'vibe_tag'],
      },
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  const rawText = response.text?.trim() ?? '';
  let parsed: Partial<StructuredTranscriptResult> = {};
  try {
    parsed = JSON.parse(rawText) as Partial<StructuredTranscriptResult>;
  } catch {
    parsed = {
      mode: hasSelectedText ? 'edit' : 'dictate',
      final_text: rawText,
      vibe_tag: 'raw',
    };
  }

  return {
    result: sanitizeResult(parsed, hasSelectedText ? 'edit' : 'dictate', request.vibeMode),
    latencyMs: Date.now() - startedAt,
    provider: 'gemini-2.5-flash',
    isMock: false,
  };
}

function buildMockResponse(
  request: TranscribeRequest,
  latencyMs: number
): TranscribeResponse {
  const selected = request.selectedText?.trim();
  const customWord = request.customDictionary[0] || '';

  let mode: DictationActionMode = selected ? 'edit' : 'dictate';
  let finalText = '';
  let vibeTag = VIBE_MODE_MAP[request.vibeMode].defaultTags[0];

  if (selected) {
    mode = 'edit';
    const clean = selected.replace(/\s+/g, ' ').trim();
    switch (request.vibeMode) {
      case 'roast_rewrite':
        finalText = `lowkey skip the corporate fluff — ${clean
          .replace(/I hope this email finds you well[.,]?\s*/gi, '')
          .replace(/Per my last email[.,]?\s*/gi, 'quick bump — ')
          .replace(/please do not hesitate to reach out/gi, 'ping me anytime')
          .replace(/kindly/gi, '')
          .replace(/moving forward/gi, 'next up')
          .replace(/\s{2,}/g, ' ')
          .trim()}`;
        vibeTag = 'de-roboted';
        break;
      case 'lock_in':
        finalText = `TL;DR: ${clean.split(/[.!?]/)[0]?.trim() || clean}.\n- Next step: ship it today.`;
        vibeTag = 'locked in';
        break;
      case 'hinglish':
        finalText = `bhai simple scene hai — ${clean
          .replace(/I hope this email finds you well[.,]?\s*/gi, '')
          .trim()}, bas ye sort kar lete hain.`;
        vibeTag = 'ekdum clean';
        break;
      case 'prompt':
        finalText = `Rewrite this message to be sharper, shorter, and zero-fluff while keeping every fact intact:\n\n${clean}`;
        vibeTag = 'prompt ready';
        break;
      default:
        finalText = clean.toLowerCase();
        vibeTag = 'clean edit';
        break;
    }
  } else {
    const pools: Record<
      VibeModeId,
      Array<{ text: string; tag: string; mode?: DictationActionMode }>
    > = {
      yapping: [
        {
          text: `yo just wrapped the ui pass${customWord ? ` for ${customWord}` : ''} and ngl the pill glow hits diff, shipping in 5`,
          tag: 'clean yap',
        },
        {
          text: 'can we push standup to 4pm? still ironing out the hotkey flow and need like 15 mins',
          tag: 'no filler',
        },
      ],
      lock_in: [
        {
          text: `- Collapsed STT + cleanup into one Gemini 2.5 Flash call (thinkingBudget: 0)\n- Added Magic Edit clipboard selection flow\n- Next: test live mic waveform in browser`,
          tag: 'locked in',
        },
        {
          text: 'Decision: keep a single structured JSON call per utterance so latency stays sub-second.',
          tag: 'sharp',
        },
      ],
      hinglish: [
        {
          text: `bhai scene ekdum sorted hai, bas ye ${customWord || 'demo'} push karna hai aur sham ko chai pe milte hain`,
          tag: 'ekdum clean',
        },
        {
          text: 'yaar ye voice flow crazy fast chal raha hai, zero lag aur proper output mil raha hai',
          tag: 'desi flow',
        },
      ],
      prompt: [
        {
          text: `Build a minimal TypeScript adapter for real-time voice transcription.\n- Requirements: single interface, clean fallback from WebSocket to REST\n- Constraints: zero hardcoded secrets, strict JSON output\n- Output: modular code ready to drop into Electron or web`,
          tag: 'prompt ready',
          mode: 'command',
        },
      ],
      roast_rewrite: [
        {
          text: 'this draft reads like a 2014 linkedin post. cut the buzzwords, say the actual point in one line, and let it breathe.',
          tag: 'cooked',
        },
      ],
    };

    const pool = pools[request.vibeMode];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    finalText = pick.text;
    vibeTag = pick.tag;
    if (pick.mode) mode = pick.mode;
  }

  return {
    result: { mode, final_text: finalText, vibe_tag: vibeTag },
    latencyMs,
    provider: 'mock',
    isMock: true,
  };
}
