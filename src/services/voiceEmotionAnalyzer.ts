/**
 * Real-Time Voice Analysis and Emotional Tone Interpretation Engine
 * 
 * Performs high-resolution acoustic feature extraction (F0 pitch autocorrelation,
 * multi-band spectral formants, energy envelope, cadence) and maps real-time speech patterns
 * to dynamic facial visemes, anti-jitter deformation properties, and nuanced emotional states.
 */

export interface VisemeBlend {
  mouthOpen: number;      // 0 (closed) to 1 (wide open)
  mouthWidth: number;     // 0 (narrow/rounded) to 1 (wide smile)
  jawOpen: number;        // 0 to 1 (mandibular displacement)
  lipRound: number;       // 0 to 1 (pucker factor)
  lipTension: number;     // 0 (relaxed) to 1 (tight)
  smileAmount: number;    // 0 to 1
  phonemeIntensity: number; // 0 to 1 (normalized acoustic energy)
  visemeKey: 'silence' | 'aa' | 'oh' | 'ee' | 'ih' | 'fv' | 'mbp' | 'th';
}

export type EmotionType = 'intimate' | 'playful' | 'excited' | 'passionate' | 'thoughtful' | 'amused' | 'attentive';

export interface EmotionalState {
  dominant: EmotionType;
  intensity: number;       // 0 to 1
  intimacy: number;        // 0 to 1
  playfulness: number;     // 0 to 1
  excitement: number;      // 0 to 1
  passion: number;         // 0 to 1
  thoughtfulness: number;  // 0 to 1
  amusement: number;       // 0 to 1
  blushLevel: number;      // 0 to 1 (vascular cheek flush)
  breathRate: number;      // Hz
  heartRateEstimate: number; // BPM proxy
}

export interface FacialAnimationRig {
  viseme: VisemeBlend;
  emotion: EmotionalState;
  eyes: {
    leftOpen: number;      // 0 (closed) to 1 (wide)
    rightOpen: number;
    gazeX: number;         // -1 (left) to 1 (right)
    gazeY: number;         // -1 (down) to 1 (up)
    pupilDilation: number; // 0.8 to 1.3
    saccadeProgress: number;
  };
  eyebrows: {
    leftArch: number;      // -1 (furrow) to 1 (raised arch)
    rightArch: number;
    furrow: number;        // 0 to 1
    raise: number;         // 0 to 1
  };
  cheeks: {
    blush: number;         // 0 to 1
    lift: number;          // 0 to 1 (smile cheek apple)
  };
  head: {
    tiltX: number;         // pitch (nod)
    tiltY: number;         // yaw (turn)
    tiltZ: number;         // roll (tilt)
    breathe: number;       // respiration cycle (0 to 1)
  };
  pitchHz: number;
  rms: number;
  speakingConfidence: number;
  acousticBands: {
    low: number;           // 100-600Hz (vowel formants F1, jaw drop)
    mid: number;           // 600-2600Hz (vowel formants F2, corner spread)
    high: number;          // 2600-7000Hz (sibilance/fricatives, teeth visibility)
  };
}

export class VoiceEmotionAnalyzer {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private timeDomainBuffer: Float32Array = new Float32Array(1024);
  private freqDomainBuffer: Uint8Array = new Uint8Array(512);

  // Filtered state smoothing with Anti-Jitter Dual-Pole EMA
  private smoothedRms: number = 0;
  private smoothedPitch: number = 220; // Hz default feminine speech
  private smoothedBrightness: number = 0.5;
  private smoothedLowBand: number = 0;
  private smoothedMidBand: number = 0;
  private smoothedHighBand: number = 0;

  private smoothedViseme: VisemeBlend = {
    mouthOpen: 0,
    mouthWidth: 0.5,
    jawOpen: 0,
    lipRound: 0,
    lipTension: 0,
    smileAmount: 0.2,
    phonemeIntensity: 0,
    visemeKey: 'silence'
  };

  // Emotional tone accumulator
  private currentEmotion: EmotionalState = {
    dominant: 'attentive',
    intensity: 0.3,
    intimacy: 0.5,
    playfulness: 0.4,
    excitement: 0.2,
    passion: 0.3,
    thoughtfulness: 0.3,
    amusement: 0.2,
    blushLevel: 0.15,
    breathRate: 0.25,
    heartRateEstimate: 75
  };

  // Facial biological animation timers
  private blinkTimer: number = 0;
  private blinkDuration: number = 0.16; // 160ms blink
  private isBlinking: boolean = false;
  private nextBlinkInterval: number = 3.5; // seconds
  private gazeTimer: number = 0;
  private targetGazeX: number = 0;
  private targetGazeY: number = 0;
  private currentGazeX: number = 0;
  private currentGazeY: number = 0;
  private respirationPhase: number = 0;
  private lastUpdateTime: number = performance.now();

  constructor(audioCtx?: AudioContext, analyser?: AnalyserNode) {
    if (audioCtx) this.audioCtx = audioCtx;
    if (analyser) this.attachAnalyser(analyser);
  }

  public attachAnalyser(analyser: AnalyserNode) {
    this.analyser = analyser;
    this.timeDomainBuffer = new Float32Array(analyser.fftSize || 1024);
    this.freqDomainBuffer = new Uint8Array(analyser.frequencyBinCount || 512);
  }

  /**
   * Updates semantic text context from latest transcript chunks to align acoustic analysis
   */
  public updateTranscriptContext(text: string) {
    const lower = text.toLowerCase();

    // Semantic emotion matching
    const intimateHits = (lower.match(/\b(love|honey|babe|sweetheart|close|touch|warm|craving|kiss|missed|hold|you and me|gorgeous|handsome)\b/g) || []).length;
    const playfulHits = (lower.match(/\b(haha|tease|play|funny|crazy|silly|fun|bet|dare|wink|cutie|trouble)\b/g) || []).length;
    const passionateHits = (lower.match(/\b(pant|breathe|sensational|craving|desire|intense|hot|lips|soft|taste|skin|bedroom|deep)\b/g) || []).length;
    const excitedHits = (lower.match(/\b(omg|wow|yes|omfg|super|amazing|cant wait|finally|let's do it|hyped)\b/g) || []).length;
    const thoughtfulHits = (lower.match(/\b(wonder|think|feel|remember|maybe|understand|listen|really|honestly|deep down)\b/g) || []).length;
    const amusedHits = (lower.match(/\b(laugh|hilarious|lmao|giggle|crack me up|chuckle|cute)\b/g) || []).length;

    // Shift emotion weights gradually
    if (intimateHits > 0) this.currentEmotion.intimacy = Math.min(1, this.currentEmotion.intimacy + intimateHits * 0.15);
    if (playfulHits > 0) this.currentEmotion.playfulness = Math.min(1, this.currentEmotion.playfulness + playfulHits * 0.15);
    if (passionateHits > 0) this.currentEmotion.passion = Math.min(1, this.currentEmotion.passion + passionateHits * 0.18);
    if (excitedHits > 0) this.currentEmotion.excitement = Math.min(1, this.currentEmotion.excitement + excitedHits * 0.15);
    if (thoughtfulHits > 0) this.currentEmotion.thoughtfulness = Math.min(1, this.currentEmotion.thoughtfulness + thoughtfulHits * 0.12);
    if (amusedHits > 0) this.currentEmotion.amusement = Math.min(1, this.currentEmotion.amusement + amusedHits * 0.16);

    this.recomputeDominantEmotion();
  }

  /**
   * Fast pitch detection via normalized autocorrelation in human vocal range (85Hz - 450Hz)
   */
  private computePitch(timeData: Float32Array, sampleRate: number): number {
    const minPeriod = Math.floor(sampleRate / 450); // ~53 samples at 24k
    const maxPeriod = Math.floor(sampleRate / 85);  // ~282 samples at 24k

    let bestR = 0;
    let bestPeriod = -1;

    for (let period = minPeriod; period <= maxPeriod; period++) {
      let r = 0;
      let energy1 = 0;
      let energy2 = 0;
      const count = timeData.length - period;
      
      for (let i = 0; i < count; i += 2) {
        const a = timeData[i];
        const b = timeData[i + period];
        r += a * b;
        energy1 += a * a;
        energy2 += b * b;
      }

      const norm = Math.sqrt(energy1 * energy2);
      if (norm > 0.0001) {
        const coeff = r / norm;
        if (coeff > bestR && coeff > 0.45) {
          bestR = coeff;
          bestPeriod = period;
        }
      }
    }

    if (bestPeriod > 0) {
      return sampleRate / bestPeriod;
    }
    return this.smoothedPitch;
  }

  /**
   * Compute multi-band spectral features
   */
  private analyzeSpectrogram(freqData: Uint8Array): {
    lowBand: number;      // 100 - 600Hz (vowel fundamentals, chest resonance)
    midBand: number;      // 600 - 2600Hz (vowel formants F1, F2)
    highBand: number;     // 2600 - 7000Hz (sibilance, fricatives 's', 'f', 't', breath)
    brightness: number;   // Spectral centroid normalized
    flux: number;
  } {
    const totalBins = freqData.length;
    const nyquist = (this.audioCtx?.sampleRate || 48000) / 2;
    const binHz = nyquist / totalBins;

    let lowSum = 0, lowCount = 0;
    let midSum = 0, midCount = 0;
    let highSum = 0, highCount = 0;
    let weightedSum = 0, totalEnergy = 0;

    for (let i = 0; i < totalBins; i++) {
      const val = freqData[i] / 255;
      const hz = i * binHz;
      weightedSum += hz * val;
      totalEnergy += val;

      if (hz >= 100 && hz < 600) {
        lowSum += val;
        lowCount++;
      } else if (hz >= 600 && hz < 2600) {
        midSum += val;
        midCount++;
      } else if (hz >= 2600 && hz < 7000) {
        highSum += val;
        highCount++;
      }
    }

    const lowAvg = lowCount > 0 ? lowSum / lowCount : 0;
    const midAvg = midCount > 0 ? midSum / midCount : 0;
    const highAvg = highCount > 0 ? highSum / highCount : 0;
    const centroid = totalEnergy > 0 ? (weightedSum / totalEnergy) : 1000;
    const brightness = Math.min(1, Math.max(0, (centroid - 500) / 3500));

    return {
      lowBand: lowAvg,
      midBand: midAvg,
      highBand: highAvg,
      brightness,
      flux: Math.abs(midAvg - lowAvg)
    };
  }

  private recomputeDominantEmotion() {
    const emotions: { type: EmotionType; score: number }[] = [
      { type: 'intimate', score: this.currentEmotion.intimacy },
      { type: 'passionate', score: this.currentEmotion.passion },
      { type: 'playful', score: this.currentEmotion.playfulness },
      { type: 'excited', score: this.currentEmotion.excitement },
      { type: 'amused', score: this.currentEmotion.amusement },
      { type: 'thoughtful', score: this.currentEmotion.thoughtfulness },
      { type: 'attentive', score: 0.35 }
    ];

    emotions.sort((a, b) => b.score - a.score);
    this.currentEmotion.dominant = emotions[0].type;
    this.currentEmotion.intensity = Math.min(1, Math.max(0.2, emotions[0].score));

    // Calculate dynamic blush based on passion & intimacy
    this.currentEmotion.blushLevel = Math.min(0.9, 0.15 + this.currentEmotion.intimacy * 0.35 + this.currentEmotion.passion * 0.4);
    
    // Respiration rate increases with excitement & passion
    this.currentEmotion.breathRate = 0.22 + (this.currentEmotion.excitement * 0.2) + (this.currentEmotion.passion * 0.25);
  }

  /**
   * Runs real-time frame step (called each animation frame ~60FPS)
   * Implements asymmetric attack/decay anti-jitter filtering for fluid phoneme transitions
   */
  public update(isSpeaking: boolean, externalVolume: number = 0): FacialAnimationRig {
    const now = performance.now();
    const dt = Math.min((now - this.lastUpdateTime) / 1000, 0.05);
    this.lastUpdateTime = now;

    let rawRms = 0;
    let pitch = this.smoothedPitch;
    let lowBand = 0;
    let midBand = 0;
    let highBand = 0;
    let brightness = 0.5;

    if (this.analyser) {
      this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);
      this.analyser.getByteFrequencyData(this.freqDomainBuffer);

      let sumSq = 0;
      for (let i = 0; i < this.timeDomainBuffer.length; i++) {
        sumSq += this.timeDomainBuffer[i] * this.timeDomainBuffer[i];
      }
      rawRms = Math.sqrt(sumSq / this.timeDomainBuffer.length);

      if (rawRms > 0.008) {
        pitch = this.computePitch(this.timeDomainBuffer, this.audioCtx?.sampleRate || 24000);
      }

      const spec = this.analyzeSpectrogram(this.freqDomainBuffer);
      lowBand = spec.lowBand;
      midBand = spec.midBand;
      highBand = spec.highBand;
      brightness = spec.brightness;
    } else {
      rawRms = externalVolume * 0.3;
    }

    // Asymmetric Attack/Decay Filter on Acoustic Signals (Fast onset ~30ms, Smooth release ~70ms)
    const attackAlpha = Math.min(1, dt * 32);
    const decayAlpha = Math.min(1, dt * 14);

    const rmsAlpha = rawRms > this.smoothedRms ? attackAlpha : decayAlpha;
    this.smoothedRms += (rawRms - this.smoothedRms) * rmsAlpha;

    const lowAlpha = lowBand > this.smoothedLowBand ? attackAlpha : decayAlpha;
    this.smoothedLowBand += (lowBand - this.smoothedLowBand) * lowAlpha;

    const midAlpha = midBand > this.smoothedMidBand ? attackAlpha : decayAlpha;
    this.smoothedMidBand += (midBand - this.smoothedMidBand) * midAlpha;

    const highAlpha = highBand > this.smoothedHighBand ? attackAlpha : decayAlpha;
    this.smoothedHighBand += (highBand - this.smoothedHighBand) * highAlpha;

    this.smoothedPitch += (pitch - this.smoothedPitch) * (attackAlpha * 0.5);
    this.smoothedBrightness += (brightness - this.smoothedBrightness) * attackAlpha;

    // Speech pattern metrics
    const isVocalizing = isSpeaking && (this.smoothedRms > 0.006);
    const phonemeIntensity = isVocalizing ? Math.min(1.0, this.smoothedRms * 8.5) : 0;
    const confidence = isVocalizing ? Math.min(1, this.smoothedRms * 8.0) : 0;

    // Real-Time Viseme Classification & Mapping
    let targetVisemeKey: VisemeBlend['visemeKey'] = 'silence';
    let targetMouthOpen = 0;
    let targetMouthWidth = 0.5;
    let targetJawOpen = 0;
    let targetLipRound = 0;
    let targetLipTension = 0;
    let targetSmile = 0.2 + this.currentEmotion.playfulness * 0.35 + this.currentEmotion.intimacy * 0.2;

    if (isVocalizing) {
      // Determine viseme phonetic form based on smoothed spectral profile
      if (this.smoothedHighBand > this.smoothedMidBand * 1.5 && this.smoothedHighBand > 0.22) {
        // Fricative / dental (f, v, s, z, th)
        targetVisemeKey = 'fv';
        targetMouthOpen = phonemeIntensity * 0.35;
        targetMouthWidth = 0.62;
        targetJawOpen = phonemeIntensity * 0.25;
        targetLipTension = 0.8;
      } else if (this.smoothedLowBand > this.smoothedMidBand * 1.4 && this.smoothedHighBand < 0.16) {
        // Rounded back vowel (oh, oo, u)
        targetVisemeKey = 'oh';
        targetMouthOpen = phonemeIntensity * 0.78;
        targetMouthWidth = 0.22;
        targetLipRound = 0.85;
        targetJawOpen = phonemeIntensity * 0.65;
      } else if (this.smoothedMidBand > 0.28 && this.smoothedBrightness > 0.52) {
        // Spread front vowel (ee, eh, i)
        targetVisemeKey = 'ee';
        targetMouthOpen = phonemeIntensity * 0.58;
        targetMouthWidth = 0.88;
        targetJawOpen = phonemeIntensity * 0.48;
        targetSmile = Math.min(1, targetSmile + 0.35);
      } else if (phonemeIntensity > 0.35) {
        // Open central vowel (aa, ah, father)
        targetVisemeKey = 'aa';
        targetMouthOpen = phonemeIntensity * 0.95;
        targetMouthWidth = 0.55;
        targetJawOpen = phonemeIntensity * 0.92;
        targetLipRound = 0.20;
      } else {
        // Neutral relaxed open (ih, uh)
        targetVisemeKey = 'ih';
        targetMouthOpen = phonemeIntensity * 0.45;
        targetMouthWidth = 0.50;
        targetJawOpen = phonemeIntensity * 0.38;
      }
    } else {
      // Resting mouth
      targetVisemeKey = 'silence';
      targetMouthOpen = 0;
      targetMouthWidth = 0.48;
      targetJawOpen = 0;
      targetLipRound = 0.05;
      targetLipTension = 0;
    }

    // Anti-Jitter Smoothing Filter on Viseme Transitions
    const visemeAlpha = isVocalizing ? Math.min(1, dt * 26) : Math.min(1, dt * 18);
    this.smoothedViseme.mouthOpen += (targetMouthOpen - this.smoothedViseme.mouthOpen) * visemeAlpha;
    this.smoothedViseme.mouthWidth += (targetMouthWidth - this.smoothedViseme.mouthWidth) * visemeAlpha;
    this.smoothedViseme.jawOpen += (targetJawOpen - this.smoothedViseme.jawOpen) * visemeAlpha;
    this.smoothedViseme.lipRound += (targetLipRound - this.smoothedViseme.lipRound) * visemeAlpha;
    this.smoothedViseme.lipTension += (targetLipTension - this.smoothedViseme.lipTension) * visemeAlpha;
    this.smoothedViseme.smileAmount += (targetSmile - this.smoothedViseme.smileAmount) * visemeAlpha;
    this.smoothedViseme.phonemeIntensity = phonemeIntensity;
    this.smoothedViseme.visemeKey = targetVisemeKey;

    // Organic Eye Blinking (Poisson distribution simulation)
    this.blinkTimer += dt;
    if (!this.isBlinking && this.blinkTimer >= this.nextBlinkInterval) {
      this.isBlinking = true;
      this.blinkTimer = 0;
      this.nextBlinkInterval = 2.0 + Math.random() * 4.0;
    }

    let eyeOpenFactor = 1.0;
    if (this.isBlinking) {
      const progress = this.blinkTimer / this.blinkDuration;
      if (progress >= 1.0) {
        this.isBlinking = false;
        eyeOpenFactor = 1.0;
      } else {
        eyeOpenFactor = progress < 0.4 ? (1 - progress / 0.4) : ((progress - 0.4) / 0.6);
      }
    }

    const passionDroop = this.currentEmotion.passion * 0.18 + this.currentEmotion.intimacy * 0.08;
    const finalLeftOpen = Math.max(0, Math.min(1, eyeOpenFactor - passionDroop));
    const finalRightOpen = Math.max(0, Math.min(1, eyeOpenFactor - passionDroop));

    // Eye Micro-Saccades
    this.gazeTimer += dt;
    if (this.gazeTimer > 1.8 + Math.random() * 2.0) {
      this.gazeTimer = 0;
      this.targetGazeX = (Math.random() - 0.5) * 0.35;
      this.targetGazeY = (Math.random() - 0.5) * 0.25;
    }
    this.currentGazeX += (this.targetGazeX - this.currentGazeX) * (dt * 4);
    this.currentGazeY += (this.targetGazeY - this.currentGazeY) * (dt * 4);

    // Respiration Phase
    this.respirationPhase += dt * (this.currentEmotion.breathRate * 2 * Math.PI);
    const breatheCycle = (Math.sin(this.respirationPhase) + 1) * 0.5;

    // Pitch contour driving eyebrow arch
    const pitchDelta = Math.min(1, Math.max(-1, (this.smoothedPitch - 210) / 100));
    const browRaise = Math.max(0, pitchDelta * 0.4) + this.currentEmotion.excitement * 0.3;
    const browFurrow = this.currentEmotion.thoughtfulness * 0.25;

    return {
      viseme: { ...this.smoothedViseme },
      emotion: { ...this.currentEmotion },
      eyes: {
        leftOpen: finalLeftOpen,
        rightOpen: finalRightOpen,
        gazeX: this.currentGazeX,
        gazeY: this.currentGazeY,
        pupilDilation: 1.0 + (this.currentEmotion.intimacy * 0.15) + (this.currentEmotion.passion * 0.2),
        saccadeProgress: Math.sin(this.gazeTimer * Math.PI)
      },
      eyebrows: {
        leftArch: browRaise,
        rightArch: browRaise * 0.95,
        furrow: browFurrow,
        raise: browRaise
      },
      cheeks: {
        blush: this.currentEmotion.blushLevel,
        lift: Math.min(1, this.smoothedViseme.smileAmount * 0.8 + this.currentEmotion.playfulness * 0.25)
      },
      head: {
        tiltX: 0,
        tiltY: 0,
        tiltZ: 0,
        breathe: breatheCycle
      },
      pitchHz: Math.round(this.smoothedPitch),
      rms: this.smoothedRms,
      speakingConfidence: confidence,
      acousticBands: {
        low: this.smoothedLowBand,
        mid: this.smoothedMidBand,
        high: this.smoothedHighBand
      }
    };
  }

  public decayEmotions(dt: number = 0.1) {
    const rate = dt * 0.02;
    this.currentEmotion.excitement = Math.max(0.15, this.currentEmotion.excitement - rate);
    this.currentEmotion.passion = Math.max(0.2, this.currentEmotion.passion - rate * 0.8);
    this.currentEmotion.amusement = Math.max(0.15, this.currentEmotion.amusement - rate);
    this.currentEmotion.thoughtfulness = Math.max(0.2, this.currentEmotion.thoughtfulness - rate);
    this.recomputeDominantEmotion();
  }
}
