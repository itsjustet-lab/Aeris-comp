/**
 * Real-Time User Microphone Non-Verbal Vocal Cue Analyzer
 *
 * Detects spontaneous non-verbal human cues from raw microphone PCM frames + FFT spectrum:
 * - Laughter / Chuckles: rhythmic amplitude pulse trains (2+ voiced bursts spaced 80–270ms apart)
 * - Gasps: sharp sudden inspiratory RMS spike with elevated high-band aspiration & rising pitch
 * - Sighs: sustained breathy exhalation (elevated 2.2k–6.5kHz ratio vs fundamental, gentle downward slope)
 * - Expressive Hums / Murmurs: steady warm low-mid fundamental resonance (110–310Hz, low ZCR)
 */

export type UserNonVerbalCueType = 'laughter' | 'gasp' | 'sigh' | 'hum';

export interface DetectedVocalCue {
  cue: UserNonVerbalCueType;
  confidence: number; // 0 to 1
  intensity: number;  // 0 to 1
  pitchHz: number;
  timestamp: number;
}

export class UserVocalCueAnalyzer {
  private sampleRate: number = 48000;
  private freqBuffer: Uint8Array = new Uint8Array(128);

  // Adaptive ambient floor
  private ambientRms: number = 0.005;

  // Burst / envelope tracking for rhythmic laughter & sharp gasps
  private isInsidePulse: boolean = false;
  private pulseStartTime: number = 0;
  private pulsePeakRms: number = 0;
  private pulsePeakHighRatio: number = 0;
  private pulsePeakZcr: number = 0;
  private pulsePeakPitch: number = 0;
  private pulseRmsHistory: number[] = [];

  // Recent distinct vocal pulses for laughter cadence detection
  private recentPulses: Array<{ start: number; end: number; peakRms: number; pitchHz: number }> = [];

  // Sustained sigh / hum accumulators
  private breathySustainMs: number = 0;
  private humSustainMs: number = 0;
  private prevRms: number = 0;

  // Per-cue cooldowns to prevent duplicate firings
  private lastCueEmitAt: Record<UserNonVerbalCueType, number> = {
    laughter: 0,
    gasp: 0,
    sigh: 0,
    hum: 0,
  };

  constructor(sampleRate: number = 48000, fftBinCount: number = 128) {
    this.sampleRate = sampleRate || 48000;
    this.freqBuffer = new Uint8Array(fftBinCount || 128);
  }

  public configure(sampleRate: number, fftBinCount: number) {
    if (sampleRate > 0) this.sampleRate = sampleRate;
    if (fftBinCount > 0 && this.freqBuffer.length !== fftBinCount) {
      this.freqBuffer = new Uint8Array(fftBinCount);
    }
  }

  private estimatePitchHz(pcm: Float32Array): number {
    const minLag = Math.max(8, Math.floor(this.sampleRate / 480));
    const maxLag = Math.min(pcm.length - 4, Math.floor(this.sampleRate / 85));
    if (maxLag <= minLag) return 0;

    let bestCorr = 0;
    let bestLag = 0;
    for (let lag = minLag; lag <= maxLag; lag += 2) {
      let sum = 0;
      let e1 = 0;
      let e2 = 0;
      const len = pcm.length - lag;
      for (let i = 0; i < len; i += 2) {
        const a = pcm[i];
        const b = pcm[i + lag];
        sum += a * b;
        e1 += a * a;
        e2 += b * b;
      }
      const denom = Math.sqrt(e1 * e2);
      if (denom > 0.0001) {
        const corr = sum / denom;
        if (corr > bestCorr && corr > 0.48) {
          bestCorr = corr;
          bestLag = lag;
        }
      }
    }
    return bestLag > 0 ? Math.round(this.sampleRate / bestLag) : 0;
  }

  /**
   * Process one microphone PCM frame (~21ms) and optional AnalyserNode.
   * Returns a DetectedVocalCue if a clear non-verbal cue is interpreted, otherwise null.
   */
  public processFrame(
    pcm: Float32Array,
    analyser: AnalyserNode | null,
    rms: number,
    frameDurationMs: number
  ): DetectedVocalCue | null {
    const now = Date.now();
    if (!pcm || pcm.length < 32) return null;

    // 1. Update adaptive noise floor slowly during quiet intervals
    if (rms < this.ambientRms * 1.8) {
      this.ambientRms = Math.max(0.0025, Math.min(0.03, this.ambientRms * 0.96 + rms * 0.04));
    }

    // 2. Zero-Crossing Rate (distinguishes unvoiced breath/aspiration vs voiced vowels/hums)
    let zcrCount = 0;
    for (let i = 1; i < pcm.length; i++) {
      if ((pcm[i - 1] >= 0 && pcm[i] < 0) || (pcm[i - 1] < 0 && pcm[i] >= 0)) {
        zcrCount++;
      }
    }
    const zcr = zcrCount / pcm.length;

    // 3. Spectral distribution (voiced fundamentals vs high-frequency breathiness)
    let lowEnergy = 0;
    let highEnergy = 0;
    if (analyser) {
      if (this.freqBuffer.length !== analyser.frequencyBinCount) {
        this.freqBuffer = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteFrequencyData(this.freqBuffer);
      const nyquist = this.sampleRate / 2;
      const binHz = nyquist / this.freqBuffer.length;
      let lowN = 0;
      let highN = 0;
      for (let i = 0; i < this.freqBuffer.length; i++) {
        const hz = i * binHz;
        const v = this.freqBuffer[i] / 255;
        if (hz >= 100 && hz < 700) {
          lowEnergy += v;
          lowN++;
        } else if (hz >= 2200 && hz < 7000) {
          highEnergy += v;
          highN++;
        }
      }
      lowEnergy = lowN > 0 ? lowEnergy / lowN : 0;
      highEnergy = highN > 0 ? highEnergy / highN : 0;
    }

    const totalBand = lowEnergy + highEnergy + 0.0001;
    const breathRatio = highEnergy / totalBand;
    const isActive = rms > Math.max(0.006, this.ambientRms * 1.9);
    const attackDelta = rms - this.prevRms;
    this.prevRms = rms;

    let detected: DetectedVocalCue | null = null;
    const pitchHz = isActive && zcr < 0.28 ? this.estimatePitchHz(pcm) : 0;

    // 4. Pulse onset/offset state machine for Laughter & Gasps
    if (isActive) {
      if (!this.isInsidePulse) {
        this.isInsidePulse = true;
        this.pulseStartTime = now;
        this.pulsePeakRms = rms;
        this.pulsePeakHighRatio = breathRatio;
        this.pulsePeakZcr = zcr;
        this.pulsePeakPitch = pitchHz;
        this.pulseRmsHistory = [rms];
      } else {
        if (rms > this.pulsePeakRms) this.pulsePeakRms = rms;
        if (breathRatio > this.pulsePeakHighRatio) this.pulsePeakHighRatio = breathRatio;
        if (zcr > this.pulsePeakZcr) this.pulsePeakZcr = zcr;
        if (pitchHz > this.pulsePeakPitch) this.pulsePeakPitch = pitchHz;
        if (this.pulseRmsHistory.length < 40) this.pulseRmsHistory.push(rms);
      }

      // Fast immediate gasp detection on sharp breathy attack
      if (
        attackDelta > Math.max(0.018, this.ambientRms * 4.2) &&
        (breathRatio > 0.56 || zcr > 0.24) &&
        now - this.pulseStartTime < 140 &&
        now - this.lastCueEmitAt.gasp > 2600
      ) {
        this.lastCueEmitAt.gasp = now;
        detected = {
          cue: 'gasp',
          confidence: Math.min(0.95, 0.62 + breathRatio * 0.35),
          intensity: Math.min(1, rms * 14),
          pitchHz: pitchHz || 240,
          timestamp: now,
        };
      }
    } else if (this.isInsidePulse) {
      const dur = now - this.pulseStartTime;
      this.isInsidePulse = false;

      // Record staccato vocal burst if short/medium energetic syllable (laughter cadence window 45–310ms)
      if (dur >= 45 && dur <= 320 && this.pulsePeakRms > Math.max(0.011, this.ambientRms * 2.5)) {
        this.recentPulses.push({
          start: this.pulseStartTime,
          end: now,
          peakRms: this.pulsePeakRms,
          pitchHz: this.pulsePeakPitch,
        });
        this.recentPulses = this.recentPulses.filter(p => now - p.end < 1100);

        // 3+ rhythmic pulses within 1.1s with short gaps (40-260ms) -> Laughter / Chuckle
        if (this.recentPulses.length >= 3 && now - this.lastCueEmitAt.laughter > 2800) {
          let validGaps = 0;
          for (let i = 1; i < this.recentPulses.length; i++) {
            const gap = this.recentPulses[i].start - this.recentPulses[i - 1].end;
            if (gap >= 25 && gap <= 280) validGaps++;
          }
          if (validGaps >= 2) {
            this.lastCueEmitAt.laughter = now;
            const avgPeak = this.recentPulses.reduce((acc, p) => acc + p.peakRms, 0) / this.recentPulses.length;
            this.recentPulses = [];
            detected = {
              cue: 'laughter',
              confidence: Math.min(0.96, 0.72 + validGaps * 0.08),
              intensity: Math.min(1, avgPeak * 12),
              pitchHz: this.pulsePeakPitch || 220,
              timestamp: now,
            };
          }
        }
      }
    }

    // 5. Sustained Sigh detection (soft unvoiced exhalation: moderate RMS, high breath ratio/ZCR, ~420ms+)
    const isBreathyFrame =
      rms > Math.max(0.0045, this.ambientRms * 1.45) &&
      rms < Math.max(0.055, this.ambientRms * 9.0) &&
      (breathRatio > 0.54 || zcr > 0.22) &&
      pitchHz === 0;

    if (isBreathyFrame) {
      this.breathySustainMs += frameDurationMs;
      if (!detected && this.breathySustainMs >= 460 && now - this.lastCueEmitAt.sigh > 3600) {
        this.lastCueEmitAt.sigh = now;
        this.breathySustainMs = 0;
        detected = {
          cue: 'sigh',
          confidence: Math.min(0.92, 0.6 + breathRatio * 0.3),
          intensity: Math.min(1, rms * 16),
          pitchHz: 0,
          timestamp: now,
        };
      }
    } else {
      this.breathySustainMs = Math.max(0, this.breathySustainMs - frameDurationMs * 1.5);
    }

    // 6. Sustained Warm Hum / Expressive Resonance (steady low-mid pitch, low ZCR, ~380ms+)
    const isHumFrame =
      rms > Math.max(0.008, this.ambientRms * 2.0) &&
      pitchHz >= 90 &&
      pitchHz <= 290 &&
      zcr < 0.14 &&
      breathRatio < 0.45;

    if (isHumFrame) {
      this.humSustainMs += frameDurationMs;
      if (!detected && this.humSustainMs >= 420 && now - this.lastCueEmitAt.hum > 4000) {
        this.lastCueEmitAt.hum = now;
        this.humSustainMs = 0;
        detected = {
          cue: 'hum',
          confidence: 0.78,
          intensity: Math.min(1, rms * 11),
          pitchHz,
          timestamp: now,
        };
      }
    } else {
      this.humSustainMs = Math.max(0, this.humSustainMs - frameDurationMs * 1.5);
    }

    return detected;
  }

  public reset() {
    this.isInsidePulse = false;
    this.recentPulses = [];
    this.breathySustainMs = 0;
    this.humSustainMs = 0;
    this.pulseRmsHistory = [];
  }
}
