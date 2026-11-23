// Safe conversion of Float32 PCM to Base64 (16-bit linear PCM at 16kHz)
export function pcmToBase64(pcmData: Float32Array): string {
  const numSamples = pcmData.length;
  const buffer = new ArrayBuffer(numSamples * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, pcmData[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true); // little-endian 16-bit
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

// Byte-aligned safe Base64 to Float32 PCM conversion (supports raw linear PCM and WAV containers)
export function base64ToPcm(base64: string, state?: { leftoverByte: number | null }): Float32Array {
  try {
    const binary = atob(base64);
    const rawLen = binary.length;
    let byteLen = rawLen;
    let bytes: Uint8Array;

    if (state && state.leftoverByte !== null) {
      bytes = new Uint8Array(rawLen + 1);
      bytes[0] = state.leftoverByte;
      for (let i = 0; i < rawLen; i++) {
        bytes[i + 1] = binary.charCodeAt(i);
      }
      state.leftoverByte = null;
      byteLen += 1;
    } else {
      bytes = new Uint8Array(rawLen);
      for (let i = 0; i < rawLen; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
    }

    // Check for WAV container ('RIFF....WAVE') and locate the 'data' chunk
    if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
      let dataOffset = 12;
      while (dataOffset + 8 <= bytes.length) {
        const id = String.fromCharCode(bytes[dataOffset], bytes[dataOffset + 1], bytes[dataOffset + 2], bytes[dataOffset + 3]);
        const view32 = new DataView(bytes.buffer, bytes.byteOffset + dataOffset + 4, 4);
        const chunkSize = view32.getUint32(0, true);
        if (id === 'data') {
          bytes = bytes.subarray(dataOffset + 8, Math.min(bytes.length, dataOffset + 8 + chunkSize));
          byteLen = bytes.length;
          break;
        }
        dataOffset += 8 + chunkSize;
      }
    }

    if (byteLen % 2 !== 0) {
      if (state) {
        state.leftoverByte = bytes[byteLen - 1];
      }
      byteLen -= 1;
    }

    const numSamples = Math.floor(byteLen / 2);
    if (numSamples <= 0) return new Float32Array(0);

    const view = new DataView(bytes.buffer, bytes.byteOffset, byteLen);
    const pcmData = new Float32Array(numSamples);
    for (let i = 0; i < numSamples; i++) {
      pcmData[i] = view.getInt16(i * 2, true) / 32768.0;
    }
    return pcmData;
  } catch (e) {
    console.warn('base64ToPcm decoding error:', e);
    return new Float32Array(0);
  }
}

// Resample Float32 PCM between arbitrary sample rates
export function resampleFloat32(source: Float32Array, inSampleRate: number, outSampleRate: number): Float32Array {
  if (inSampleRate === outSampleRate || source.length === 0) {
    return source;
  }
  const ratio = inSampleRate / outSampleRate;
  const newLength = Math.round(source.length / ratio);
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const originalPos = i * ratio;
    const index = Math.floor(originalPos);
    const nextIndex = Math.min(index + 1, source.length - 1);
    const fraction = originalPos - index;
    result[i] = source[index] * (1 - fraction) + source[nextIndex] * fraction;
  }
  return result;
}

/**
 * Native Hardware-Clocked Web Audio Streaming PCM Player.
 * Schedules audio directly on the browser C++ hardware timeline for gapless, continuous playback.
 */
export class StreamingPCMPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  // Exact hardware timeline tracking
  private nextPlayTime = 0;
  private scheduledSources: AudioBufferSourceNode[] = [];
  private isClosed = false;

  // Byte alignment state for incoming PCM chunks
  private decodeState = { leftoverByte: null as number | null };

  // Volume & state dispatching
  private animFrameId: number | null = null;
  private lastSpeakingState = false;
  private speakingStopTimer: any = null;

  // Callbacks
  public onVolume?: (vol: number) => void;
  public onSpeaking?: (speaking: boolean) => void;

  private ownsContext = false;

  constructor(existingCtx?: AudioContext) {
    if (existingCtx) {
      this.ctx = existingCtx;
      this.ownsContext = false;
      this.setupNodes();
    } else {
      this.ownsContext = true;
      this.initAudioContext();
    }
  }

  private initAudioContext() {
    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return;

      this.ctx = new AudioCtxClass();
      this.setupNodes();
    } catch (e) {
      console.warn('Failed to initialize AudioContext:', e);
    }
  }

  private setupNodes() {
    if (!this.ctx) return;
    try {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(1.0, this.ctx.currentTime);

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.2;

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.startMeterLoop();
    } catch (e) {
      console.warn('Failed to setup audio nodes:', e);
    }
  }

  private startMeterLoop() {
    let lastVolumePushTime = 0;
    const updateMeter = () => {
      if (this.isClosed) return;

      if (this.ctx && this.analyser) {
        const currentTime = this.ctx.currentTime;
        const now = performance.now();
        const isCurrentlyPlaying = currentTime < this.nextPlayTime;

        if (isCurrentlyPlaying !== this.lastSpeakingState) {
          if (isCurrentlyPlaying) {
            if (this.speakingStopTimer) {
              clearTimeout(this.speakingStopTimer);
              this.speakingStopTimer = null;
            }
            this.lastSpeakingState = true;
            this.onSpeaking?.(true);
          } else {
            // Hold speaking state for 450ms across inter-chunk micro-pauses to prevent premature turn drops
            if (!this.speakingStopTimer) {
              this.speakingStopTimer = setTimeout(() => {
                if (this.ctx && this.ctx.currentTime >= this.nextPlayTime) {
                  this.lastSpeakingState = false;
                  this.onSpeaking?.(false);
                }
                this.speakingStopTimer = null;
              }, 220);
            }
          }
        }

        // Throttle volume callbacks to ~12fps to avoid React UI thrashing
        if (this.onVolume && (now - lastVolumePushTime > 80)) {
          lastVolumePushTime = now;
          if (isCurrentlyPlaying) {
            const data = new Uint8Array(this.analyser.frequencyBinCount);
            this.analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              sum += data[i];
            }
            const avg = sum / (data.length * 255);
            this.onVolume(Math.min(avg * 3.0, 1.0));
          } else {
            this.onVolume(0);
          }
        }
      }

      this.animFrameId = requestAnimationFrame(updateMeter);
    };

    this.animFrameId = requestAnimationFrame(updateMeter);
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate || 48000;
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (e) {}
    }
  }

  /**
   * Push incoming 24kHz Base64 linear PCM chunk from Gemini Live API.
   * Schedules playback gaplessly on the Web Audio hardware clock with anti-buzzing jitter buffer.
   */
  public pushChunk(base64: string): void {
    if (this.isClosed || !base64 || !this.ctx) return;
    
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const pcmData = base64ToPcm(base64, this.decodeState);
    if (pcmData.length === 0) return;

    const currentTime = this.ctx.currentTime;
    const isStartingFresh = (this.nextPlayTime <= currentTime);

    // If starting fresh from silence or after an idle period, apply a 16-sample micro-ramp
    // to eliminate DC step offset clicks/buzzes
    if (isStartingFresh && pcmData.length >= 16) {
      for (let i = 0; i < 16; i++) {
        pcmData[i] *= (i / 16);
      }
    }

    // Create 24kHz native AudioBuffer; browser C++ engine resamples to output rate with SIMD sinc filtering
    const audioBuffer = this.ctx.createBuffer(1, pcmData.length, 24000);
    audioBuffer.getChannelData(0).set(pcmData);

    const source = this.ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.masterGain!);

    // Jitter buffer logic:
    // If starting from idle/silence, schedule with a fast 25ms pre-roll for low-latency start.
    // If playback is actively running, chain gaplessly to nextPlayTime.
    let startTime: number;
    if (isStartingFresh) {
      startTime = currentTime + 0.01;
    } else if (this.nextPlayTime < currentTime) {
      // Under-run: start immediately at current time without inserting an artificial gap
      startTime = currentTime + 0.005;
    } else {
      startTime = this.nextPlayTime;
    }

    source.start(startTime);
    this.nextPlayTime = startTime + audioBuffer.duration;

    this.scheduledSources.push(source);
    source.onended = () => {
      const idx = this.scheduledSources.indexOf(source);
      if (idx !== -1) {
        this.scheduledSources.splice(idx, 1);
      }
    };

    if (!this.lastSpeakingState) {
      this.lastSpeakingState = true;
      if (this.speakingStopTimer) {
        clearTimeout(this.speakingStopTimer);
        this.speakingStopTimer = null;
      }
      this.onSpeaking?.(true);
    }
  }

  /**
   * Play pre-encoded full audio (WAV, MP3, AAC) or raw PCM using browser native AudioContext.
   */
  public async playEncodedAudio(base64: string): Promise<void> {
    if (this.isClosed || !base64 || !this.ctx) return;
    await this.resume();

    try {
      const binary = atob(base64);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const audioBuffer = await this.ctx.decodeAudioData(bytes.buffer.slice(0));
      const source = this.ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.masterGain!);

      const currentTime = this.ctx.currentTime;
      const startTime = Math.max(currentTime + 0.005, this.nextPlayTime);
      source.start(startTime);
      this.nextPlayTime = startTime + audioBuffer.duration;
      this.scheduledSources.push(source);

      source.onended = () => {
        const idx = this.scheduledSources.indexOf(source);
        if (idx !== -1) this.scheduledSources.splice(idx, 1);
      };

      if (!this.lastSpeakingState) {
        this.lastSpeakingState = true;
        if (this.speakingStopTimer) {
          clearTimeout(this.speakingStopTimer);
          this.speakingStopTimer = null;
        }
        this.onSpeaking?.(true);
      }
    } catch (e) {
      // If decodeAudioData fails (e.g. raw linear PCM), fall back to streaming PCM chunk
      this.pushChunk(base64);
    }
  }

  /**
   * Plays server-synthesized real female vocal reference audio mixed smoothly into the live voice stream.
   */
  public playAcousticReference(_synthPreset: string, audioBase64?: string): void {
    if (this.isClosed || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (audioBase64) {
      this.pushChunk(audioBase64);
    }
  }

  public getIsPlaying(): boolean {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    return this.ctx.currentTime < this.nextPlayTime && this.scheduledSources.length > 0;
  }

  public getRemainingPlaybackMs(): number {
    if (!this.ctx || this.ctx.state !== 'running') return 0;
    const remSec = Math.max(0, this.nextPlayTime - this.ctx.currentTime);
    return Math.round(remSec * 1000);
  }

  public setPlaybackGain(targetGain: number, rampSec: number = 0.06): void {
    if (!this.ctx || !this.masterGain) return;
    const clamped = Math.max(0.0, Math.min(1.2, targetGain));
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(clamped, now + Math.max(0.01, rampSec));
    } catch (e) {}
  }

  public stop(): void {
    if (this.speakingStopTimer) {
      clearTimeout(this.speakingStopTimer);
      this.speakingStopTimer = null;
    }

    for (const src of this.scheduledSources) {
      try {
        src.stop();
        src.disconnect();
      } catch (e) {}
    }
    this.scheduledSources = [];

    if (this.ctx) {
      this.nextPlayTime = this.ctx.currentTime;
    } else {
      this.nextPlayTime = 0;
    }

    this.decodeState = { leftoverByte: null };

    if (this.lastSpeakingState) {
      this.lastSpeakingState = false;
      this.onSpeaking?.(false);
    }
    this.onVolume?.(0);
  }

  public close(): void {
    this.isClosed = true;
    this.stop();
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    try {
      if (this.masterGain) {
        this.masterGain.disconnect();
        this.masterGain = null;
      }
      if (this.analyser) {
        this.analyser.disconnect();
        this.analyser = null;
      }
      if (this.ownsContext && this.ctx) {
        if (this.ctx.state !== 'closed') {
          this.ctx.close().catch(() => {});
        }
        this.ctx = null;
      } else {
        this.ctx = null;
      }
    } catch (e) {}
  }
}

export function playBase64Audio(base64: string, sampleRate: number = 24000): Promise<void> {
  return new Promise((resolve) => {
    if (!base64) {
      resolve();
      return;
    }
    try {
      const player = new StreamingPCMPlayer();
      player.pushChunk(base64);
      setTimeout(() => {
        player.close();
        resolve();
      }, 500);
    } catch (err) {
      resolve();
    }
  });
}
