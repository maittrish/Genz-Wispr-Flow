import { GoogleGenAI, Type } from '@google/genai';
import {
  DictationActionMode,
  ProviderId,
  StructuredTranscriptResult,
  TranscribeRequest,
  TranscribeResponse,
  VibeModeId,
} from '../src/shared/types';
import {
  buildSingleCallSystemPrompt,
  buildUserInstructionText,
} from '../src/shared/prompts';
import { VIBE_MODE_MAP } from '../src/shared/vibes';

export interface TranscribeProvider {
  readonly id: ProviderId | 'mock';
  transcribe(request: TranscribeRequest): Promise<TranscribeResponse>;
}

/**
 * Gemini API rejects codec parameters on some audio MIME types
 * (e.g. "audio/webm;codecs=opus" -> "audio/webm").
 */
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

  // Remove accidental single surrounding quote pair only if model ignored instruction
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

  return {
    mode,
    final_text: finalText,
    vibe_tag: vibeTag,
  };
}

/**
 * PRIMARY SINGLE-CALL PIPELINE:
 * Sends audio + active Vibe Mode + optional selected text in ONE call
 * to gemini-2.5-flash with thinkingBudget: 0 and strict JSON schema.
 */
export class GeminiFlashSingleCallProvider implements TranscribeProvider {
  readonly id: ProviderId = 'gemini-2.5-flash';
  private cachedClient: GoogleGenAI | null = null;
  private cachedKey = '';

  private getClient(apiKey: string): GoogleGenAI {
    if (!this.cachedClient || this.cachedKey !== apiKey) {
      this.cachedClient = new GoogleGenAI({ apiKey });
      this.cachedKey = apiKey;
    }
    return this.cachedClient;
  }

  async transcribe(request: TranscribeRequest): Promise<TranscribeResponse> {
    const apiKey = request.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      throw new Error(
        'Missing GEMINI_API_KEY. Add your key in Settings or flip on demo mode.'
      );
    }

    const startedAt = Date.now();
    const hasSelectedText = Boolean(request.selectedText && request.selectedText.trim().length > 0);
    const systemInstruction = buildSingleCallSystemPrompt(
      request.vibeMode,
      request.customDictionary,
      hasSelectedText
    );
    const userPrompt = buildUserInstructionText(request.selectedText);
    const mimeType = normalizeAudioMimeType(request.mimeType);

    const ai = this.getClient(apiKey);

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType,
                data: request.audioBase64,
              },
            },
            {
              text: userPrompt,
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        temperature: request.vibeMode === 'roast_rewrite' ? 0.5 : 0.2,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            mode: {
              type: Type.STRING,
              enum: ['dictate', 'edit', 'command'],
              description:
                'dictate for direct voice-to-text, edit for modifying SELECTED_TEXT, command for generative instructions.',
            },
            final_text: {
              type: Type.STRING,
              description:
                'Exact ready-to-paste text with zero surrounding quotes, preamble, or commentary.',
            },
            vibe_tag: {
              type: Type.STRING,
              description:
                'Short lowercase 1-2 word reaction like "clean", "locked in", "ekdum clean", or "de-roboted".',
            },
          },
          required: ['mode', 'final_text', 'vibe_tag'],
        },
        thinkingConfig: {
          thinkingBudget: 0,
        },
      },
    });

    const rawText = response.text?.trim() ?? '';
    let parsed: Partial<StructuredTranscriptResult> = {};
    try {
      parsed = JSON.parse(rawText) as Partial<StructuredTranscriptResult>;
    } catch {
      // Defensive fallback if model ever returns unexpected plain text
      parsed = {
        mode: hasSelectedText ? 'edit' : 'dictate',
        final_text: rawText,
        vibe_tag: 'raw',
      };
    }

    const result = sanitizeResult(
      parsed,
      hasSelectedText ? 'edit' : 'dictate',
      request.vibeMode
    );

    return {
      result,
      latencyMs: Date.now() - startedAt,
      provider: this.id,
      isMock: false,
    };
  }
}

/**
 * Adapter stub for future WebSocket streaming via `gemini-transcribe-live-1`.
 * Keeps the same `TranscribeProvider` contract so the rest of yapflow stays untouched.
 */
export class GeminiLiveTranscribeProvider implements TranscribeProvider {
  readonly id: ProviderId = 'gemini-transcribe-live-1';
  private readonly fallback = new GeminiFlashSingleCallProvider();

  async transcribe(request: TranscribeRequest): Promise<TranscribeResponse> {
    // Future integration point:
    // Open a bidirectional WebSocket session to `gemini-transcribe-live-1`
    // streaming 16kHz PCM16 chunks in real time (via src/lib/audioRecorder.ts PCM encoder)
    // and finalize with the same single-pass JSON structure.
    // For now, transparently delegate to the single-call Gemini 2.5 Flash pipeline.
    return this.fallback.transcribe(request);
  }
}

/**
 * Local demo provider so users can feel the full floating pill, waveform,
 * Magic Edit, stats, and auto-paste flow before pasting an API key.
 */
export class MockTranscribeProvider implements TranscribeProvider {
  readonly id = 'mock' as const;

  async transcribe(request: TranscribeRequest): Promise<TranscribeResponse> {
    const startedAt = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 420 + Math.floor(Math.random() * 260)));

    const selected = request.selectedText?.trim();
    const hasCustom = request.customDictionary.length > 0;
    const customWord = hasCustom ? request.customDictionary[0] : '';

    let mode: DictationActionMode = selected ? 'edit' : 'dictate';
    let finalText = '';
    let vibeTag = VIBE_MODE_MAP[request.vibeMode].defaultTags[0];

    if (selected) {
      mode = 'edit';
      const concise = selected.replace(/\s+/g, ' ').trim();
      switch (request.vibeMode) {
        case 'roast_rewrite':
          finalText = `lowkey skip the fluff — ${concise
            .replace(/I hope this email finds you well[.,]?\s*/gi, '')
            .replace(/please do not hesitate to/gi, 'just')
            .replace(/kindly/gi, '')
            .replace(/\s{2,}/g, ' ')
            .trim()}`;
          vibeTag = 'de-roboted';
          break;
        case 'lock_in':
          finalText = `TL;DR: ${concise.split(/[.!?]/)[0]?.trim() || concise}. Next step: ship it today.`;
          vibeTag = 'locked in';
          break;
        case 'hinglish':
          finalText = `bhai simple scene hai — ${concise}, bas ye sort kar lete hain.`;
          vibeTag = 'ekdum clean';
          break;
        case 'prompt':
          finalText = `Rewrite the following text to be sharper, shorter, and more direct. Preserve all facts and skip corporate filler:\n\n${concise}`;
          vibeTag = 'prompt ready';
          break;
        default:
          finalText = concise.toLowerCase().replace(/\s+/g, ' ');
          vibeTag = 'clean edit';
          break;
      }
    } else {
      const samples: Record<VibeModeId, Array<{ text: string; tag: string; mode?: DictationActionMode }>> = {
        yapping: [
          {
            text: `yo just wrapped the ui pass${customWord ? ` for ${customWord}` : ''} and ngl the pill glow actually hits diff, pushing in 5`,
            tag: 'clean yap',
          },
          {
            text: 'can we push the standup to 4pm? still debugging the hotkey flow and need like 20 mins',
            tag: 'no filler',
          },
        ],
        lock_in: [
          {
            text: `- Shipped single-call Gemini 2.5 Flash pipeline (thinkingBudget: 0)\n- Added Magic Edit clipboard selection flow\n- Next: verify macOS Accessibility prompt${customWord ? `\n- Confirm ${customWord} terminology` : ''}`,
            tag: 'locked in',
          },
          {
            text: 'Key decision: collapse STT and cleanup into one multimodal call to cut latency under 1s.',
            tag: 'sharp',
          },
        ],
        hinglish: [
          {
            text: `bhai scene ekdum sorted hai, bas ye ${customWord || 'feature'} push karna hai aur sham ko chai pe milte hain`,
            tag: 'ekdum clean',
          },
          {
            text: 'yaar ye API call super fast chal raha hai, zero lag aur proper output mil raha hai',
            tag: 'desi flow',
          },
        ],
        prompt: [
          {
            text: `Build a minimal TypeScript adapter for real-time audio transcription.\n- Requirements: single interface, clean fallback from WebSocket to REST\n- Constraints: zero hardcoded secrets, strict JSON output\n- Output: modular code with inline doc comments${customWord ? ` mentioning ${customWord}` : ''}`,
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

      const pool = samples[request.vibeMode];
      const pick = pool[Math.floor(Math.random() * pool.length)];
      finalText = pick.text;
      vibeTag = pick.tag;
      if (pick.mode) mode = pick.mode;
    }

    return {
      result: {
        mode,
        final_text: finalText,
        vibe_tag: vibeTag,
      },
      latencyMs: Date.now() - startedAt,
      provider: 'mock',
      isMock: true,
    };
  }
}

const flashProvider = new GeminiFlashSingleCallProvider();
const liveProvider = new GeminiLiveTranscribeProvider();
const mockProvider = new MockTranscribeProvider();

export function resolveTranscribeProvider(options: {
  provider: ProviderId;
  mockMode: boolean;
  hasApiKey: boolean;
}): TranscribeProvider {
  if (options.mockMode || !options.hasApiKey) {
    return mockProvider;
  }
  if (options.provider === 'gemini-transcribe-live-1') {
    return liveProvider;
  }
  return flashProvider;
}
