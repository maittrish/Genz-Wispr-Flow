export interface RecordedAudio {
  base64: string;
  mimeType: string;
  durationMs: number;
  byteLength: number;
}

export interface RecorderOptions {
  deviceId?: string;
  usePcmWav?: boolean;
  barsCount?: number;
  onLevels?: (levels: number[], volume: number) => void;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Downsamples Float32 PCM chunks to 16kHz mono Int16 WAV.
 * Useful as a universal fallback and ready for future `gemini-transcribe-live-1` PCM streaming.
 */
function encodePcm16Wav(chunks: Float32Array[], sourceSampleRate: number): ArrayBuffer {
  const targetSampleRate = 16000;
  const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  let samples = merged;
  if (sourceSampleRate !== targetSampleRate && totalSamples > 0) {
    const ratio = sourceSampleRate / targetSampleRate;
    const newLength = Math.max(1, Math.round(totalSamples / ratio));
    const downsampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(totalSamples, Math.floor((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += merged[j];
        count += 1;
      }
      downsampled[i] = count > 0 ? sum / count : merged[start] ?? 0;
    }
    samples = downsampled;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let writeOffset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(writeOffset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    writeOffset += 2;
  }

  return buffer;
}

function pickSupportedMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export class YapAudioRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private mediaChunks: Blob[] = [];
  private pcmProcessor: ScriptProcessorNode | null = null;
  private pcmChunks: Float32Array[] = [];
  private startedAt = 0;
  private usePcmWav = false;
  private activeMimeType = 'audio/webm';
  private active = false;

  async start(options: RecorderOptions = {}): Promise<void> {
    this.cleanup();

    const constraints: MediaStreamConstraints = {
      audio:
        options.deviceId && options.deviceId !== 'default'
          ? {
              deviceId: { ideal: options.deviceId },
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            }
          : {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.stream = stream;
    this.startedAt = Date.now();
    this.active = true;

    // Live audio-reactive analysis via Web Audio API AnalyserNode
    const audioCtx = new AudioContext();
    this.audioCtx = audioCtx;
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.72;
    source.connect(analyser);
    this.analyser = analyser;

    const barsCount = options.barsCount ?? 18;
    const freqData = new Uint8Array(analyser.frequencyBinCount);

    const tickLevels = () => {
      if (!this.active || !this.analyser) return;
      this.analyser.getByteFrequencyData(freqData);
      const levels: number[] = [];
      let sum = 0;
      const step = Math.max(1, Math.floor((freqData.length * 0.75) / barsCount));
      for (let i = 0; i < barsCount; i++) {
        const val = freqData[Math.min(freqData.length - 1, i * step + 1)] ?? 0;
        const norm = Math.min(1, val / 215);
        // Subtle organic center weighting
        const centerDist = Math.abs(i - (barsCount - 1) / 2) / (barsCount / 2);
        const boosted = Math.min(1, norm * (1.25 - centerDist * 0.45));
        levels.push(boosted);
        sum += norm;
      }
      options.onLevels?.(levels, sum / barsCount);
      this.rafId = requestAnimationFrame(tickLevels);
    };
    this.rafId = requestAnimationFrame(tickLevels);

    const preferredMime = pickSupportedMimeType();
    this.usePcmWav = Boolean(options.usePcmWav) || !preferredMime;

    if (this.usePcmWav) {
      this.pcmChunks = [];
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      source.connect(processor);
      processor.connect(audioCtx.destination);
      processor.onaudioprocess = (ev) => {
        if (!this.active) return;
        const input = ev.inputBuffer.getChannelData(0);
        this.pcmChunks.push(new Float32Array(input));
      };
      this.pcmProcessor = processor;
      this.activeMimeType = 'audio/wav';
    } else {
      this.mediaChunks = [];
      this.activeMimeType = preferredMime;
      const recorder = new MediaRecorder(stream, {
        mimeType: preferredMime,
        audioBitsPerSecond: 32000, // compact upload for ultra-low latency
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) this.mediaChunks.push(ev.data);
      };
      this.mediaRecorder = recorder;
      recorder.start(100);
    }
  }

  async stop(): Promise<RecordedAudio> {
    if (!this.active) {
      throw new Error('Recorder is not active');
    }
    this.active = false;
    const durationMs = Math.max(0, Date.now() - this.startedAt);

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.usePcmWav) {
      const sampleRate = this.audioCtx?.sampleRate ?? 48000;
      const wavBuffer = encodePcm16Wav(this.pcmChunks, sampleRate);
      this.cleanup();
      return {
        base64: arrayBufferToBase64(wavBuffer),
        mimeType: 'audio/wav',
        durationMs,
        byteLength: wavBuffer.byteLength,
      };
    }

    const recorder = this.mediaRecorder;
    if (!recorder) {
      this.cleanup();
      throw new Error('MediaRecorder missing');
    }

    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(this.mediaChunks, { type: this.activeMimeType || 'audio/webm' }));
      };
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        resolve(new Blob(this.mediaChunks, { type: this.activeMimeType || 'audio/webm' }));
      }
    });

    const buffer = await blob.arrayBuffer();
    const mimeType = blob.type || this.activeMimeType || 'audio/webm';
    this.cleanup();

    return {
      base64: arrayBufferToBase64(buffer),
      mimeType,
      durationMs,
      byteLength: buffer.byteLength,
    };
  }

  cancel(): void {
    this.active = false;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.pcmProcessor) {
      try {
        this.pcmProcessor.disconnect();
      } catch {
        // ignore
      }
      this.pcmProcessor = null;
    }
    this.analyser = null;
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.mediaRecorder = null;
    this.mediaChunks = [];
    this.pcmChunks = [];
  }
}
