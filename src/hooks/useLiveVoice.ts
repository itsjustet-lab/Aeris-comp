import { useState, useRef, useEffect, useCallback } from 'react';
import { pcmToBase64, StreamingPCMPlayer } from '../audioUtils';
import { VoiceEmotionAnalyzer } from '../services/voiceEmotionAnalyzer';
import { UserVocalCueAnalyzer, DetectedVocalCue } from '../services/userVocalCueAnalyzer';
import { ACCENT_OPTIONS } from '../data/voices';
import {
  extractNonVerbalReactionFromText,
  NonVerbalReactionType,
} from '../responsePostProcessor';

export interface EmotionalResonanceState {
  cue: string;
  companionMood: string;
  intensity: number;
  at: number;
}

export interface NonVerbalReactionEvent {
  effect: NonVerbalReactionType;
  cssClass: string;
  at: number;
}

export type VoiceVerificationStatus = 'idle' | 'pending' | 'verified' | 'mismatch';

export const NON_VERBAL_CSS_TRIGGER_MAP: Record<NonVerbalReactionType, string> = {
  teasing: 'animate-companion-teasing',
  laughter: 'animate-companion-laughter',
  gasp: 'animate-companion-gasp',
  sigh: 'animate-companion-sigh',
  hum: 'animate-companion-hum',
};

const CANONICAL_GEMINI_VOICE_MAP: Record<string, string> = {
  leda: 'Leda',
  aoede: 'Aoede',
  zephyr: 'Zephyr',
  despina: 'Despina',
  callirrhoe: 'Callirrhoe',
  laomedeia: 'Laomedeia',
  autonoe: 'Autonoe',
  achernar: 'Achernar',
  kore: 'Kore',
  sulafat: 'Sulafat',
  sulefat: 'Sulafat',
  erinome: 'Erinome',
  pulcherrima: 'Pulcherrima',
  vindemiatrix: 'Vindemiatrix',
  gacrux: 'Gacrux',
  // ElevenLabs ID/name -> canonical Gemini Live fallback voice
  tiffany: 'Aoede',
  '6adn1kb0hjpdcocrukmq': 'Aoede',
  'tiffany-classic': 'Vindemiatrix',
  'tiffany (classic)': 'Vindemiatrix',
  '9jy2hjvxxo2q4ker4y1b': 'Vindemiatrix',
  jessica: 'Autonoe',
  cgsgspj2msm6clmckdw9: 'Autonoe',
  raven: 'Sulafat',
  nysnomeqieauh8egrnrq: 'Sulafat',
  nylo: 'Gacrux',
  gbdio39thauinuigcmpm: 'Gacrux',
  laura: 'Laomedeia',
  fgy2whtyppnridtdskh5: 'Laomedeia',
  rae: 'Callirrhoe',
  pyg1xntdbvdclmvswmc0: 'Callirrhoe',
  bella: 'Achernar',
  hpp4j3vqnfwauoo0d1us: 'Achernar',
  sarah: 'Erinome',
  exavitqu4vr4xnsdxmal: 'Erinome',
  lily: 'Despina',
  pfzp5jqg7iqjiquc4bku: 'Despina',
};

export function resolveExpectedGeminiVoice(voiceInput?: string): string {
  if (!voiceInput) return 'Sulafat';
  const clean = voiceInput.trim().toLowerCase();
  return CANONICAL_GEMINI_VOICE_MAP[clean] || 'Aoede';
}

function resampleFloat32(input: Float32Array, fromSampleRate: number, toSampleRate: number = 16000): Float32Array {
  if (!fromSampleRate || Math.abs(fromSampleRate - toSampleRate) < 100) return input;
  const ratio = fromSampleRate / toSampleRate;
  const newLength = Math.round(input.length / ratio);
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const originIndex = i * ratio;
    const indexFloor = Math.floor(originIndex);
    const indexCeil = Math.min(input.length - 1, Math.ceil(originIndex));
    const frac = originIndex - indexFloor;
    result[i] = input[indexFloor] * (1 - frac) + input[indexCeil] * frac;
  }
  return result;
}

// Strict female-only voice profile sanitizer
function enforceFemaleVoice(input?: string): string {
  if (!input) return 'Sulafat';
  const clean = input.trim().toLowerCase();
  if (['puck', 'charon', 'fenrir', 'orion', 'adam', 'antoni', 'arnold', 'josh', 'sam', 'george', 'marcus'].includes(clean)) {
    return 'Leda';
  }
  return input.trim();
}

// Buffer window constants (in milliseconds) for music-resistant, ultra-snappy turn handoff
const USER_SILENCE_BUFFER_WINDOW_MS = 290;      // Crisp end-of-speech pause even with background music
const MIN_USER_SPEECH_DURATION_MS = 85;         // Ignore brief background clicks/beats while catching short words ("Hey", "Yeah")
const POST_SENTENCE_SILENCE_BUFFER_MS = 220;    // Clean echo guard window after AI finishes speaking

// Non-verbal vocalizations & text cue tokens subject to filtering & CSS reaction mapping
const NON_VERBAL_FILLER_REGEX = /\b(?:heavy\s+breath(?:ing|s)?|deep\s+breath(?:ing|s)?|ragged\s+breath(?:ing|s)?|glug+|mmm+n*h*|mm+h*|sigh(?:s|ing)?|gasp(?:s|ing)?|groan(?:s|ing)?|moan(?:s|ing)?|pant(?:s|ing)?|giggle(?:s|ing)?|chuckle(?:s|ing)?|laugh(?:s|ing)?|slurp(?:s|ing)?|gulp(?:s|ing)?|purr(?:s|ing)?|yawn(?:s|ing)?|cough(?:s|ing)?|sniff(?:s|ing)?|whimper(?:s|ing)?|hum(?:s|ming)?|gh+k+|uh+h*|um+m*|hm+m*|hah+h*|ah+h*|oh+h*|shh+)\b/gi;
const STAGE_ACTION_DELIMITED_REGEX = /\*[^*]+\*|\([^)]+\)|\[[^\]]+\]|<[^>]+>/g;
const STANDALONE_CUE_WORDS_REGEX = /(?:^|[.!?,;:\-–—…]\s*|\s+)\b(?:heavy\s+breath(?:ing|s)?|deep\s+breath(?:ing|s)?|soft\s+(?:moan|sigh|gasp|giggle|chuckle)(?:s|ing)?|moan(?:s|ing)?|groan(?:s|ing)?|giggle(?:s|ing)?|sigh(?:s|ing)?|gasp(?:s|ing)?|chuckle(?:s|ing)?|pant(?:s|ing)?|grunt(?:s|ing)?|whimper(?:s|ing)?|purr(?:s|ing)?|glug(?:\s+glug)*)\b(?=\s*[,!?.…:;\-–—]|$)/gi;

export interface ConversationalVocalFilterResult {
  hasNonVerbalFillers: boolean;
  isContextualizedSentence: boolean;
  shouldSuppressAudio: boolean;
  targetGain: number;
  sanitizedText: string;
  reactionEffect: NonVerbalReactionType | null;
  reactionCssClass: string | null;
}

/**
 * Identifies and strips text-based non-verbal cues (*giggles*, [moans], (sighs), <laugh>,
 * and bare cue words like "heavy breathing" / "moaning") from the display transcript stream,
 * mapping them instead to the non-verbal reaction CSS classes defined in `src/index.css`.
 */
export function evaluateConversationalVocalFilter(rawText: string): ConversationalVocalFilterResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return {
      hasNonVerbalFillers: false,
      isContextualizedSentence: true,
      shouldSuppressAudio: false,
      targetGain: 1.0,
      sanitizedText: '',
      reactionEffect: null,
      reactionCssClass: null,
    };
  }

  NON_VERBAL_FILLER_REGEX.lastIndex = 0;
  STAGE_ACTION_DELIMITED_REGEX.lastIndex = 0;
  const hasExplicitFillerToken = NON_VERBAL_FILLER_REGEX.test(trimmed);
  const hasStageAction = STAGE_ACTION_DELIMITED_REGEX.test(trimmed);
  const hasNonVerbalFillers = hasExplicitFillerToken || hasStageAction;

  const reactionEffect = extractNonVerbalReactionFromText(trimmed);
  const reactionCssClass = reactionEffect ? NON_VERBAL_CSS_TRIGGER_MAP[reactionEffect] : null;

  // Strictly remove bracketed/asterisked/angle stage cues AND bare non-verbal label words
  let cleanDisplay = trimmed
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(STAGE_ACTION_DELIMITED_REGEX, ' ')
    .replace(/\b(?:heavy\s+breath(?:ing|s)?|ragged\s+breath(?:ing|s)?|breathless\s+panting)\b/gi, ' ');

  // Pass twice so adjacent stacked cues ("... heavy breathing moaning") strip cleanly
  cleanDisplay = cleanDisplay
    .replace(STANDALONE_CUE_WORDS_REGEX, ' ')
    .replace(/\b(?:heavy\s+breath(?:ing|s)?|moans?|moaning|groans?|groaning|giggles?|giggling|sighs?|sighing|gasps?|gasping|panting|chuckles?|chuckling)\b/gi, ' ')
    .replace(/\s+([,?!;.])/g, '$1')
    .replace(/^[.,;:\s\-–—]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    hasNonVerbalFillers,
    isContextualizedSentence: cleanDisplay.length > 0,
    shouldSuppressAudio: false,
    targetGain: 1.0,
    sanitizedText: cleanDisplay,
    reactionEffect,
    reactionCssClass,
  };
}

export function useLiveVoice(
  memory: string,
  persona: string,
  voice: string,
  accent: string = 'latina'
) {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isUserTalking, setIsUserTalking] = useState(false);
  const [volume, setVolume] = useState(0);
  const [micVolume, setMicVolume] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coProcessorStatus, setCoProcessorStatus] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<Array<{ role: 'user' | 'model'; text: string; id: number }>>([]);
  const [lastUserVocalCue, setLastUserVocalCue] = useState<DetectedVocalCue | null>(null);
  const [emotionalResonance, setEmotionalResonance] = useState<EmotionalResonanceState | null>(null);
  const [nonVerbalReaction, setNonVerbalReaction] = useState<NonVerbalReactionEvent | null>(null);
  const [appliedSessionVoice, setAppliedSessionVoice] = useState<string | null>(null);
  const [voiceVerificationStatus, setVoiceVerificationStatus] = useState<VoiceVerificationStatus>('idle');
  const statusClearTimerRef = useRef<any>(null);
  const cueClearTimerRef = useRef<any>(null);
  const resonanceClearTimerRef = useRef<any>(null);
  const reactionClearTimerRef = useRef<any>(null);
  const reactionSeriesTimersRef = useRef<any[]>([]);
  const voiceVerifyRetriesRef = useRef<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<StreamingPCMPlayer | null>(null);
  const analyzerRef = useRef<VoiceEmotionAnalyzer>(new VoiceEmotionAnalyzer());
  const userCueAnalyzerRef = useRef<UserVocalCueAnalyzer>(new UserVocalCueAnalyzer());
  const micAnimFrameRef = useRef<number | null>(null);
  const isSpeakingRef = useRef(false);
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;

  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const personaRef = useRef(persona);
  personaRef.current = persona;
  const voiceRef = useRef(enforceFemaleVoice(voice));
  voiceRef.current = enforceFemaleVoice(voice);
  const accentRef = useRef(accent);
  accentRef.current = accent;

  const pingIntervalRef = useRef<any>(null);
  const connectTimeoutRef = useRef<any>(null);
  const wakeLockRef = useRef<any>(null);
  const hasSentInitialGreetingRef = useRef(false);
  const pendingTextQueueRef = useRef<string[]>([]);

  const currentTurnVocalFilterRef = useRef<ConversationalVocalFilterResult>({
    hasNonVerbalFillers: false,
    isContextualizedSentence: true,
    shouldSuppressAudio: false,
    targetGain: 1.0,
    sanitizedText: '',
    reactionEffect: null,
    reactionCssClass: null,
  });

  const triggerNonVerbalReaction = useCallback((effect: NonVerbalReactionType) => {
    const cssClass = NON_VERBAL_CSS_TRIGGER_MAP[effect];
    setNonVerbalReaction({ effect, cssClass, at: Date.now() });
    if (reactionClearTimerRef.current) clearTimeout(reactionClearTimerRef.current);
    reactionClearTimerRef.current = setTimeout(() => setNonVerbalReaction(null), 2800);

    const semanticCueMap: Record<NonVerbalReactionType, string> = {
      laughter: 'laugh giggle amused',
      gasp: 'gasp omg wow',
      sigh: 'sigh intimate soft',
      hum: 'hum warm attentive',
      teasing: 'tease playful wink kiss',
    };
    analyzerRef.current.updateTranscriptContext(semanticCueMap[effect] || effect);
  }, []);

  const clearReactionSeriesTimers = useCallback(() => {
    if (reactionSeriesTimersRef.current.length > 0) {
      for (const t of reactionSeriesTimersRef.current) {
        clearTimeout(t);
      }
      reactionSeriesTimersRef.current = [];
    }
  }, []);

  const triggerNonVerbalReactionSeries = useCallback((series: NonVerbalReactionType[]) => {
    clearReactionSeriesTimers();
    if (!series || series.length === 0) return;
    triggerNonVerbalReaction(series[0]);
    for (let i = 1; i < Math.min(series.length, 4); i++) {
      const nextEffect = series[i];
      const tid = setTimeout(() => {
        triggerNonVerbalReaction(nextEffect);
      }, i * 720);
      reactionSeriesTimersRef.current.push(tid);
    }
  }, [clearReactionSeriesTimers, triggerNonVerbalReaction]);

  const stopPlayback = useCallback(() => {
    clearReactionSeriesTimers();
    if (playerRef.current) {
      playerRef.current.stop();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    setIsSpeaking(false);
    isSpeakingRef.current = false;
    setVolume(0);
  }, [clearReactionSeriesTimers]);

  const interruptCompanion = useCallback(() => {
    stopPlayback();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ interrupted: true }));
      } catch (e) {}
    }
  }, [stopPlayback]);

  const toggleMute = useCallback(() => {
    setIsMuted(prev => {
      const next = !prev;
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getAudioTracks().forEach(track => {
          track.enabled = !next;
        });
      }
      return next;
    });
  }, []);

  const disconnect = useCallback(() => {
    if (connectTimeoutRef.current) {
      clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }

    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }

    if (micAnimFrameRef.current) {
      cancelAnimationFrame(micAnimFrameRef.current);
      micAnimFrameRef.current = null;
    }

    if (wakeLockRef.current) {
      try {
        wakeLockRef.current.release();
      } catch (e) {}
      wakeLockRef.current = null;
    }

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch (e) {}
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    }

    if (playerRef.current) {
      try {
        playerRef.current.close();
      } catch (e) {}
      playerRef.current = null;
    }

    if (audioCtxRef.current) {
      try {
        if (audioCtxRef.current.state !== 'closed') {
          audioCtxRef.current.close().catch(() => {});
        }
      } catch (e) {}
      audioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'close' }));
        wsRef.current.close();
      } catch (e) {}
      wsRef.current = null;
    }

    userCueAnalyzerRef.current.reset();
    if (cueClearTimerRef.current) {
      clearTimeout(cueClearTimerRef.current);
      cueClearTimerRef.current = null;
    }
    if (resonanceClearTimerRef.current) {
      clearTimeout(resonanceClearTimerRef.current);
      resonanceClearTimerRef.current = null;
    }
    if (reactionClearTimerRef.current) {
      clearTimeout(reactionClearTimerRef.current);
      reactionClearTimerRef.current = null;
    }
    setLastUserVocalCue(null);
    setEmotionalResonance(null);
    setNonVerbalReaction(null);
    setAppliedSessionVoice(null);
    setVoiceVerificationStatus('idle');
    voiceVerifyRetriesRef.current = 0;

    setIsConnected(false);
    setIsConnecting(false);
    setIsSpeaking(false);
    setIsThinking(false);
    isSpeakingRef.current = false;
    setIsUserTalking(false);
    setVolume(0);
    setMicVolume(0);
    hasSentInitialGreetingRef.current = false;
  }, []);

  const connect = useCallback(async () => {
    if (isConnecting) return;
    if (wsRef.current) {
      disconnect();
    }

    setIsConnecting(true);
    setError(null);
    setVoiceVerificationStatus('pending');
    setAppliedSessionVoice(null);
    voiceVerifyRetriesRef.current = 0;

    // Synchronously create and unlock AudioContext BEFORE any promise or await
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxClass) {
      setError("Web Audio is not supported in this browser.");
      setIsConnecting(false);
      return;
    }

    let audioCtx = audioCtxRef.current;
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioCtxClass();
      audioCtxRef.current = audioCtx;
    }

    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    // Play 1-sample silent sound synchronously to guarantee Web Audio is fully active
    try {
      const silentBuf = audioCtx.createBuffer(1, 1, 22050);
      const bufSrc = audioCtx.createBufferSource();
      bufSrc.buffer = silentBuf;
      bufSrc.connect(audioCtx.destination);
      bufSrc.start(0);
    } catch (e) {}

    // Safeguard timeout - starts immediately so UI never hangs indefinitely
    if (connectTimeoutRef.current) clearTimeout(connectTimeoutRef.current);
    connectTimeoutRef.current = setTimeout(() => {
      console.warn("Voice connection attempt timed out");
      setError("Connection timed out. Please tap to try again.");
      disconnect();
    }, 12000);

    // Initialize PCM Player with active audio context
    const player = new StreamingPCMPlayer(audioCtx);
    player.onSpeaking = (speaking) => {
      setIsSpeaking(speaking);
      isSpeakingRef.current = speaking;
    };
    player.onVolume = (vol) => {
      setVolume(vol);
    };
    playerRef.current = player;

    if (player.getAnalyser()) {
      analyzerRef.current.attachAnalyser(player.getAnalyser()!);
    }

    try {
      // 1. Immediately open WebSocket to Gemini Live server without waiting on mic
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let activeMicStream: MediaStream | null = null;

      const wireMicStream = (stream: MediaStream) => {
        activeMicStream = stream;
        mediaStreamRef.current = stream;
        if (!audioCtx) return;
        if (ws.readyState !== WebSocket.OPEN) return;
        if (processorRef.current) return; // Already wired
        try {
          if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
          }
          mediaStreamRef.current = stream;
          const micSource = audioCtx.createMediaStreamSource(stream);

          const micAnalyser = audioCtx.createAnalyser();
          micAnalyser.fftSize = 512;
          micAnalyser.smoothingTimeConstant = 0.25;
          micSource.connect(micAnalyser);
          userCueAnalyzerRef.current.configure(audioCtx.sampleRate || 48000, micAnalyser.frequencyBinCount);

          const sampleRate = audioCtx.sampleRate || 48000;
          const binHz = sampleRate / micAnalyser.fftSize;
          // Human speech band: 150 Hz - 3400 Hz (captures both male & female voice fundamentals/formants while rejecting sub-bass/kick & cymbals)
          const vocalBinStart = Math.max(1, Math.floor(150 / binHz));
          const vocalBinEnd = Math.min(micAnalyser.frequencyBinCount - 1, Math.ceil(3400 / binHz));
          const bassBinEnd = Math.max(1, Math.floor(140 / binHz));
          const trebleBinStart = Math.min(micAnalyser.frequencyBinCount - 1, Math.floor(4000 / binHz));
          const vadFreqData = new Uint8Array(micAnalyser.frequencyBinCount);
          const vocalPeakScratch: number[] = [];

          const meterFreqData = new Uint8Array(micAnalyser.frequencyBinCount);

          const updateMicMeter = () => {
            if (!mediaStreamRef.current) return;
            if (audioCtx && audioCtx.state === 'suspended') {
              audioCtx.resume().catch(() => {});
            }
            if (isMutedRef.current) {
              setMicVolume(0);
              setIsUserTalking(false);
            } else {
              micAnalyser.getByteFrequencyData(meterFreqData);
              let sum = 0;
              const count = Math.max(1, vocalBinEnd - vocalBinStart + 1);
              for (let i = vocalBinStart; i <= vocalBinEnd; i++) {
                sum += meterFreqData[i];
              }
              const avg = sum / (count * 255);
              const meterVol = Math.min(avg * 2.8, 1.0);
              setMicVolume(meterVol);
            }
            micAnimFrameRef.current = requestAnimationFrame(updateMicMeter);
          };
          micAnimFrameRef.current = requestAnimationFrame(updateMicMeter);

          // Use 1024-sample frame size (~21.3ms at 48kHz) for low-latency silence buffer window tracking
          const processor = audioCtx.createScriptProcessor(1024, 1, 1);
          processorRef.current = processor;

          const frameDurationMs = (1024 / sampleRate) * 1000;
          let silenceDurationMs = 0;
          let speechDurationMs = 0;
          let speechOnsetDurationMs = 0;
          let consecutiveTailFrames = 0;
          let hasSpokenInTurn = false;
          let hasDispatchedTurnDuringSilence = false;
          let lastAiSpokeTime = 0;
          // Adaptive background noise + beat-variance tracker (models steady or rhythmic instrumental music)
          let ambientFloor = 0.005;
          let ambientRmsDev = 0.002;
          let ambientVocalFloor = 0.03;
          let ambientVocalDev = 0.015;
          // Active speaker loudness reference (detects immediate drop-off when user stops speaking over music)
          let speakingRmsEma = 0.0;
          let speakingVocalEma = 0.0;
          let preRollFrames: Float32Array[] = [];
          let pcmBuffer: Float32Array = new Float32Array(0);
          const currentGain = 1.85;

          const resetTurnCaptureState = () => {
            hasSpokenInTurn = false;
            speechOnsetDurationMs = 0;
            consecutiveTailFrames = 0;
            silenceDurationMs = 0;
            speechDurationMs = 0;
            speakingRmsEma = 0.0;
            speakingVocalEma = 0.0;
            pcmBuffer = new Float32Array(0);
            preRollFrames = [];
            setIsUserTalking(false);
          };

          processor.onaudioprocess = (e) => {
            if (ws.readyState !== WebSocket.OPEN || !audioCtx) return;
            if (audioCtx.state === 'suspended') {
              audioCtx.resume().catch(() => {});
            }
            if (isMutedRef.current) {
              // If muted mid-utterance, cleanly flush the spoken turn instead of dropping it
              if (hasSpokenInTurn && !hasDispatchedTurnDuringSilence && speechDurationMs >= MIN_USER_SPEECH_DURATION_MS) {
                if (pcmBuffer.length > 0) {
                  const base64 = pcmToBase64(pcmBuffer);
                  if (base64) {
                    try {
                      ws.send(JSON.stringify({ audio: base64, speaking: true }));
                    } catch {}
                  }
                }
                hasDispatchedTurnDuringSilence = true;
                try {
                  ws.send(JSON.stringify({ turnComplete: true }));
                } catch {}
              }
              resetTurnCaptureState();
              return;
            }

            const rawPcm = e.inputBuffer.getChannelData(0);

            let sumSq = 0;
            for (let i = 0; i < rawPcm.length; i++) {
              sumSq += rawPcm[i] * rawPcm[i];
            }
            const rms = Math.sqrt(sumSq / rawPcm.length);

            // Frame-synchronous formant-peak spectral analysis (150-3400Hz top-8 peaks stay strong on relaxed male/female speech while rejecting music bass/cymbals)
            micAnalyser.getByteFrequencyData(vadFreqData);
            vocalPeakScratch.length = 0;
            for (let i = vocalBinStart; i <= vocalBinEnd; i++) {
              vocalPeakScratch.push(vadFreqData[i]);
            }
            vocalPeakScratch.sort((a, b) => b - a);
            const topK = Math.min(8, vocalPeakScratch.length);
            let vocalTopSum = 0;
            for (let i = 0; i < topK; i++) {
              vocalTopSum += vocalPeakScratch[i];
            }
            const vocalEnergy = topK > 0 ? Math.min(vocalTopSum / (topK * 255), 1.0) : 0;

            let nonVocalPeakSum = 0;
            let nonVocalBins = 0;
            for (let i = 0; i <= bassBinEnd; i++) {
              nonVocalPeakSum += vadFreqData[i];
              nonVocalBins++;
            }
            for (let i = trebleBinStart; i < Math.min(vadFreqData.length, trebleBinStart + 16); i++) {
              nonVocalPeakSum += vadFreqData[i];
              nonVocalBins++;
            }
            const nonVocalEnergy = nonVocalBins > 0 ? Math.min(nonVocalPeakSum / (nonVocalBins * 255), 1.0) : 0;
            const vocalRatio = vocalEnergy / (vocalEnergy + nonVocalEnergy + 0.005);

            const now = Date.now();
            const isHardwarePlaying = playerRef.current?.getIsPlaying() ?? false;
            const isAiSpeaking = isHardwarePlaying || isSpeakingRef.current;

            let bargeInSustainMs = (processor as any).__bargeInSustainMs || 0;
            // Allow deliberate loud voice barge-in (e.g. "Hey stop!") during long/continuous stories or singing
            // while rejecting both speaker echo and background instrumental music
            if (isAiSpeaking) {
              lastAiSpokeTime = now;
              const bargeInRmsThreshold = Math.max(0.06, ambientFloor * 4.2 + ambientRmsDev * 2.8 + 0.02);
              const bargeInVocalThreshold = Math.max(0.24, ambientVocalFloor * 2.0 + 0.08);
              if (rms > bargeInRmsThreshold && vocalEnergy > bargeInVocalThreshold && vocalRatio >= 0.34) {
                bargeInSustainMs += frameDurationMs;
              } else {
                bargeInSustainMs = 0;
              }
              (processor as any).__bargeInSustainMs = bargeInSustainMs;

              if (bargeInSustainMs >= 240) {
                (processor as any).__bargeInSustainMs = 0;
                stopPlayback();
                try {
                  ws.send(JSON.stringify({ interrupted: true }));
                } catch {}
                lastAiSpokeTime = 0;
                // Fall through immediately to start capturing the interrupting speech
              } else {
                resetTurnCaptureState();
                return;
              }
            } else if (now - lastAiSpokeTime < POST_SENTENCE_SILENCE_BUFFER_MS) {
              (processor as any).__bargeInSustainMs = 0;
              resetTurnCaptureState();
              return;
            }

            // Real-time non-verbal vocal cue detection (laughter, gasp, sigh, expressive hum)
            const detectedCue = userCueAnalyzerRef.current.processFrame(rawPcm, micAnalyser, rms, frameDurationMs);
            if (detectedCue && ws.readyState === WebSocket.OPEN) {
              setLastUserVocalCue(detectedCue);
              if (cueClearTimerRef.current) clearTimeout(cueClearTimerRef.current);
              cueClearTimerRef.current = setTimeout(() => setLastUserVocalCue(null), 3200);
              try {
                ws.send(JSON.stringify({
                  type: 'userVocalCue',
                  cue: detectedCue.cue,
                  confidence: detectedCue.confidence,
                  intensity: detectedCue.intensity,
                  pitchHz: detectedCue.pitchHz,
                }));
              } catch {}
            }

            // Adapt ambient noise & music-beat variance floor when idle (supports quiet rooms AND loud background music)
            if (!hasSpokenInTurn) {
              const rmsDelta = Math.abs(rms - ambientFloor);
              const vocalDelta = Math.abs(vocalEnergy - ambientVocalFloor);
              const rmsRate = rms < ambientFloor ? 0.14 : (rms < ambientFloor * 1.9 + 0.010 ? 0.06 : 0.015);
              const vocalRate = vocalEnergy < ambientVocalFloor ? 0.14 : (vocalEnergy < ambientVocalFloor * 1.8 + 0.05 ? 0.06 : 0.015);
              ambientFloor = Math.max(0.0020, Math.min(0.12, ambientFloor * (1 - rmsRate) + rms * rmsRate));
              ambientVocalFloor = Math.max(0.015, Math.min(0.65, ambientVocalFloor * (1 - vocalRate) + vocalEnergy * vocalRate));
              ambientRmsDev = Math.max(0.0008, Math.min(0.05, ambientRmsDev * 0.94 + Math.min(rmsDelta, 0.06) * 0.06));
              ambientVocalDev = Math.max(0.008, Math.min(0.22, ambientVocalDev * 0.94 + Math.min(vocalDelta, 0.25) * 0.06));
            }

            // Speech onset thresholds: responsive on relaxed conversational speech in quiet rooms,
            // while automatically rising above steady & rhythmic background music when music is playing!
            const hasElevatedBackground = ambientFloor > 0.010;
            const startRmsThreshold = Math.max(
              0.0055,
              ambientFloor + Math.max(ambientFloor * 0.90, ambientRmsDev * 2.4) + 0.003
            );
            const startVocalThreshold = Math.max(
              0.055,
              ambientVocalFloor + Math.max(ambientVocalFloor * 0.70, ambientVocalDev * 2.1) + 0.020
            );

            // Speech continuation thresholds: combines ambient music floor + relative drop-off from speaker's own voice level
            const speakerRelRmsFloor = Math.min(speakingRmsEma, 0.10) * 0.32;
            const speakerRelVocalFloor = Math.min(speakingVocalEma, 0.65) * 0.30;
            const continueRmsThreshold = Math.max(
              0.0045,
              ambientFloor + Math.max(ambientFloor * 0.65, ambientRmsDev * 1.8) + 0.002,
              speakerRelRmsFloor
            );
            const continueVocalThreshold = Math.max(
              0.045,
              ambientVocalFloor + Math.max(ambientVocalFloor * 0.50, ambientVocalDev * 1.6) + 0.015,
              speakerRelVocalFloor
            );

            const downsampledRaw = audioCtx.sampleRate === 16000
              ? new Float32Array(rawPcm)
              : resampleFloat32(rawPcm, audioCtx.sampleRate, 16000);

            const downsampled = new Float32Array(downsampledRaw.length);
            for (let i = 0; i < downsampledRaw.length; i++) {
              downsampled[i] = Math.max(-1, Math.min(1, downsampledRaw[i] * currentGain));
            }

            const passesMusicRatio = !hasElevatedBackground || vocalRatio >= 0.28;
            const isVoiceActive =
              rms > startRmsThreshold &&
              vocalEnergy > startVocalThreshold &&
              passesMusicRatio;
            const isVoiceContinuing =
              rms > continueRmsThreshold &&
              vocalEnergy > continueVocalThreshold &&
              (!hasElevatedBackground || vocalRatio >= 0.24);

            if (!hasSpokenInTurn) {
              if (isVoiceActive) {
                speechOnsetDurationMs += frameDurationMs;
              } else {
                speechOnsetDurationMs = Math.max(0, speechOnsetDurationMs - frameDurationMs * 1.5);
              }

              // Open speech turn after ~55ms (~3 frames) of sustained vocal-band activity
              // (pre-roll restores the preceding ~260ms so initial consonants are never clipped)
              if (speechOnsetDurationMs >= 55) {
                hasSpokenInTurn = true;
                hasDispatchedTurnDuringSilence = false;
                speechOnsetDurationMs = 0;
                consecutiveTailFrames = 0;
                silenceDurationMs = 0;
                speechDurationMs = 55;
                speakingRmsEma = rms;
                speakingVocalEma = vocalEnergy;
                setIsUserTalking(true);
                if (preRollFrames.length > 0) {
                  const totalPreRoll = preRollFrames.reduce((acc, f) => acc + f.length, 0);
                  const preRollCombined = new Float32Array(pcmBuffer.length + totalPreRoll);
                  preRollCombined.set(pcmBuffer);
                  let offset = pcmBuffer.length;
                  for (const pf of preRollFrames) {
                    preRollCombined.set(pf, offset);
                    offset += pf.length;
                  }
                  pcmBuffer = preRollCombined;
                  preRollFrames = [];
                }
              } else {
                // Maintain ~260ms rolling pre-roll buffer so initial consonants are never clipped
                preRollFrames.push(downsampled);
                if (preRollFrames.length > 12) {
                  preRollFrames.shift();
                }
                return;
              }
            } else {
              if (isVoiceContinuing) {
                consecutiveTailFrames++;
                speechDurationMs += frameDurationMs;
                // Require ~64ms (3 frames) of genuine vocal speech to reset silence countdown so drum hits/chords never reset it
                if (consecutiveTailFrames >= 3) {
                  silenceDurationMs = 0;
                  speakingRmsEma = speakingRmsEma * 0.88 + rms * 0.12;
                  speakingVocalEma = speakingVocalEma * 0.88 + vocalEnergy * 0.12;
                }
              } else {
                consecutiveTailFrames = 0;
                silenceDurationMs += frameDurationMs;
                // While paused below speech level, gently track background floor if music volume rose during the turn
                if (silenceDurationMs >= 110 && rms < speakingRmsEma * 0.55) {
                  ambientFloor = Math.max(0.0020, Math.min(0.12, ambientFloor * 0.96 + rms * 0.04));
                  ambientVocalFloor = Math.max(0.015, Math.min(0.65, ambientVocalFloor * 0.96 + vocalEnergy * 0.04));
                }
              }
            }

            const combined = new Float32Array(pcmBuffer.length + downsampled.length);
            combined.set(pcmBuffer);
            combined.set(downsampled, pcmBuffer.length);
            pcmBuffer = combined;

            while (pcmBuffer.length >= 1024) {
              const chunkToSend = pcmBuffer.subarray(0, 1024);
              pcmBuffer = pcmBuffer.subarray(1024);
              const base64 = pcmToBase64(chunkToSend);
              if (base64) {
                try {
                  ws.send(JSON.stringify({ audio: base64, speaking: true }));
                } catch (err) {}
              }
            }

            // Silence Buffer Window check:
            // Finalize turn once silenceDurationMs reaches USER_SILENCE_BUFFER_WINDOW_MS (420ms) after >=110ms of speech,
            // or if continuous speech exceeds 10000ms.
            if (
              !hasDispatchedTurnDuringSilence &&
              ((silenceDurationMs >= USER_SILENCE_BUFFER_WINDOW_MS &&
                speechDurationMs >= MIN_USER_SPEECH_DURATION_MS) ||
                speechDurationMs >= 10000)
            ) {
              if (pcmBuffer.length > 0) {
                const base64 = pcmToBase64(pcmBuffer);
                pcmBuffer = new Float32Array(0);
                if (base64) {
                  try {
                    ws.send(JSON.stringify({ audio: base64, speaking: true }));
                  } catch (err) {}
                }
              }
              hasDispatchedTurnDuringSilence = true;
              resetTurnCaptureState();

              try {
                ws.send(JSON.stringify({ turnComplete: true }));
              } catch (e) {}
            } else if (silenceDurationMs >= USER_SILENCE_BUFFER_WINDOW_MS && speechDurationMs < MIN_USER_SPEECH_DURATION_MS) {
              resetTurnCaptureState();
            }
          };

          (window as any).__activeAudioProcessor = processor;

          const silenceGain = audioCtx.createGain();
          // Extremely minute non-zero value prevents Chromium/Safari audio thread from suspending the processor
          silenceGain.gain.value = 0.0000001;
          micSource.connect(processor);
          processor.connect(silenceGain);
          silenceGain.connect(audioCtx.destination);
        } catch (err) {
          console.warn("Error setting up audio processor:", err);
        }
      };

      // 2. Parallel mic acquisition with hardware echoCancellation + noiseSuppression + autoGainControl
      if (navigator?.mediaDevices?.getUserMedia) {
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        }).catch(() => navigator.mediaDevices.getUserMedia({ audio: true }))
          .then((st) => {
            wireMicStream(st);
          })
          .catch((err) => {
            console.warn("Microphone access not available:", err);
            setError("Microphone permission is needed for voice chat. Please allow microphone access.");
          });
      }

      ws.onopen = () => {
        setIsConnected(true);
        setIsConnecting(false);
        setError(null);
        if (connectTimeoutRef.current) {
          clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }

        if (activeMicStream) {
          wireMicStream(activeMicStream);
        }

        // Keep screen awake if available
        if ('wakeLock' in navigator) {
          try {
            (navigator as any).wakeLock.request('screen')
              .then((lock: any) => { wakeLockRef.current = lock; })
              .catch(() => {});
          } catch (e) {}
        }

        // Send initial setup to backend with conversational parameters
        try {
          ws.send(JSON.stringify({
            type: 'init',
            voice: enforceFemaleVoice(voiceRef.current),
            persona: personaRef.current.trim(),
            memory: memoryRef.current,
            accent: accentRef.current,
            temperature: 0.95,
            topP: 0.95,
          }));
        } catch (e) {
          console.warn("Init send failed:", e);
        }

        // Keep-alive heartbeat ping every 10s
        pingIntervalRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping' }));
            } catch (e) {}
          }
        }, 10000);
      };

      ws.onmessage = (event) => {
        let msg: any;
        try {
          msg = JSON.parse(event.data);
        } catch (e) {
          return;
        }

        if (msg.type === 'ready') {
          setIsConnecting(false);
          if (connectTimeoutRef.current) {
            clearTimeout(connectTimeoutRef.current);
            connectTimeoutRef.current = null;
          }
          // Explicitly ensure AudioContext is resumed for web audio graph
          if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
          // Flush any text messages queued while connecting
          if (pendingTextQueueRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
            const toFlush = [...pendingTextQueueRef.current];
            pendingTextQueueRef.current = [];
            for (const item of toFlush) {
              try {
                ws.send(JSON.stringify({ text: item }));
              } catch (e) {}
            }
          }
        }

        if (msg.interrupted) {
          const isDelivering = (playerRef.current?.getIsPlaying() ?? false) || isSpeakingRef.current;
          if (!isDelivering) {
            stopPlayback();
          }
        }

        if (msg.type === 'sessionConfigVerified') {
          const expectedVoice = resolveExpectedGeminiVoice(voiceRef.current);
          const serverApplied = String(msg.appliedVoice || '').trim();
          const serverRequested = String(msg.requestedVoice || '').trim().toLowerCase();
          const currentUiVoice = voiceRef.current.trim().toLowerCase();

          const voiceMatches =
            serverApplied.toLowerCase() === expectedVoice.toLowerCase() &&
            (!serverRequested || serverRequested === currentUiVoice);

          if (voiceMatches) {
            setAppliedSessionVoice(serverApplied);
            setVoiceVerificationStatus('verified');
            voiceVerifyRetriesRef.current = 0;
          } else {
            console.warn(
              `[VoiceVerification] Mismatch detected: UI="${voiceRef.current}" (expected Gemini voice "${expectedVoice}") vs Session applied="${serverApplied}" (requested "${serverRequested}")`
            );
            setAppliedSessionVoice(serverApplied || null);
            setVoiceVerificationStatus('mismatch');
            if (voiceVerifyRetriesRef.current < 2 && ws.readyState === WebSocket.OPEN) {
              voiceVerifyRetriesRef.current += 1;
              setVoiceVerificationStatus('pending');
              try {
                ws.send(JSON.stringify({
                  type: 'init',
                  voice: enforceFemaleVoice(voiceRef.current),
                  persona: personaRef.current.trim(),
                  memory: memoryRef.current,
                  accent: accentRef.current,
                  forceRestart: true,
                  strictVoiceVerify: true,
                }));
              } catch (e) {}
            } else {
              setError(`Selected voice (${expectedVoice}) could not be confirmed in the active session.`);
            }
          }
        }

        if (msg.type === 'modelNonVerbalCue' && (msg.reaction || Array.isArray(msg.series))) {
          const validEffects: NonVerbalReactionType[] = ['teasing', 'laughter', 'gasp', 'sigh', 'hum'];
          const validSeries = Array.isArray(msg.series)
            ? msg.series.filter((r: any): r is NonVerbalReactionType => validEffects.includes(r))
            : [];
          if (validSeries.length > 0) {
            triggerNonVerbalReactionSeries(validSeries);
          } else if (msg.reaction && validEffects.includes(msg.reaction)) {
            triggerNonVerbalReaction(msg.reaction as NonVerbalReactionType);
          }
        }

        if (msg.type === 'nonVerbalSound' && msg.audioBase64) {
          setIsThinking(false);
          const validEffects: NonVerbalReactionType[] = ['teasing', 'laughter', 'gasp', 'sigh', 'hum'];
          const validSeries = Array.isArray(msg.series)
            ? msg.series.filter((r: any): r is NonVerbalReactionType => validEffects.includes(r))
            : [];
          if (validSeries.length > 0) {
            triggerNonVerbalReactionSeries(validSeries);
          } else if (msg.reaction && validEffects.includes(msg.reaction)) {
            triggerNonVerbalReaction(msg.reaction as NonVerbalReactionType);
          }
          if (playerRef.current) {
            playerRef.current.setPlaybackGain(0.86);
            playerRef.current.playEncodedAudio(msg.audioBase64).catch(() => {});
          }
        }

        if (msg.type === 'transcript' && msg.text) {
          if (msg.role === 'model') {
            // Identify & filter out text-based nonverbal cues, mapping them to index.css reaction triggers
            const filterEval = evaluateConversationalVocalFilter(msg.text);
            currentTurnVocalFilterRef.current = filterEval;

            if (filterEval.reactionEffect) {
              triggerNonVerbalReaction(filterEval.reactionEffect);
            }

            if (playerRef.current) {
              playerRef.current.setPlaybackGain(filterEval.targetGain);
            }

            const textToDisplay = filterEval.sanitizedText;
            if (textToDisplay) {
              analyzerRef.current.updateTranscriptContext(textToDisplay);
              if (!msg.isChunk) {
                setTranscripts(prev => [
                  ...prev,
                  { role: msg.role, text: textToDisplay, id: Date.now() + Math.random() }
                ]);
                window.dispatchEvent(new CustomEvent('ai-transcript-update', { 
                  detail: { role: msg.role, text: textToDisplay, fullTranscript: textToDisplay } 
                }));
              }
            }
          } else {
            analyzerRef.current.updateTranscriptContext(msg.text);
            if (!msg.isChunk) {
              setTranscripts(prev => [
                ...prev,
                { role: msg.role, text: msg.text, id: Date.now() + Math.random() }
              ]);
              window.dispatchEvent(new CustomEvent('ai-transcript-update', { 
                detail: { role: msg.role, text: msg.text, fullTranscript: msg.text } 
              }));
            }
          }
        }

        if (msg.type === 'thinking') {
          setIsThinking(Boolean(msg.isThinking));
        }

        if (msg.audio && playerRef.current) {
          setIsThinking(false);
          const activeFilter = currentTurnVocalFilterRef.current;
          // Suppress standalone non-verbal filler audio; otherwise schedule gaplessly with filtered gain
          if (!activeFilter.shouldSuppressAudio) {
            playerRef.current.setPlaybackGain(activeFilter.targetGain);
            playerRef.current.pushChunk(msg.audio);
          }
        }

        if (msg.type === 'ttsFallback' && msg.text) {
          setIsThinking(false);
          const filterEval = evaluateConversationalVocalFilter(String(msg.text));
          if (filterEval.reactionEffect) {
            triggerNonVerbalReaction(filterEval.reactionEffect);
          }
          const cleanSpeakableText = filterEval.sanitizedText;
          if (cleanSpeakableText && typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
              window.speechSynthesis.cancel();
              const utterance = new SpeechSynthesisUtterance(cleanSpeakableText);
              const voices = window.speechSynthesis.getVoices();
              const isAae = String(msg.accent || '').toLowerCase().includes('african');
              const femaleVoice = voices.find(v =>
                /^en/i.test(v.lang) &&
                /(aria|jenny|samantha|victoria|zira|ava|allison|susan|karen|moira|tessa|serena|female|woman)/i.test(v.name) &&
                !/(david|mark|daniel|george|alex|fred|ralph|jorge|diego)/i.test(v.name)
              ) || voices.find(v => /^en/i.test(v.lang) && !/(david|mark|daniel|george|alex|fred)/i.test(v.name));
              if (femaleVoice) utterance.voice = femaleVoice;
              utterance.pitch = isAae ? 1.02 : 1.08;
              utterance.rate = isAae ? 0.98 : 1.02;
              utterance.onstart = () => {
                setIsSpeaking(true);
                isSpeakingRef.current = true;
              };
              utterance.onend = () => {
                setIsSpeaking(false);
                isSpeakingRef.current = false;
              };
              utterance.onerror = () => {
                setIsSpeaking(false);
                isSpeakingRef.current = false;
              };
              window.speechSynthesis.speak(utterance);
            } catch (e) {}
          }
        }

        if (msg.turnComplete || msg.type === 'turnComplete') {
          setIsThinking(false);
          // Reset vocal filter for next turn after sentence playback completes
          currentTurnVocalFilterRef.current = {
            hasNonVerbalFillers: false,
            isContextualizedSentence: true,
            shouldSuppressAudio: false,
            targetGain: 1.0,
            sanitizedText: '',
            reactionEffect: null,
            reactionCssClass: null,
          };
        }

        if (msg.type === 'acousticReference' && playerRef.current) {
          const activeFilter = currentTurnVocalFilterRef.current;
          if (activeFilter.isContextualizedSentence && !activeFilter.shouldSuppressAudio) {
            playerRef.current.setPlaybackGain(0.92);
            playerRef.current.playAcousticReference(msg.synthPreset || '', msg.audioBase64);
          }
        }

        if (msg.type === 'emotionalResonance' && msg.cue) {
          const resState: EmotionalResonanceState = {
            cue: String(msg.cue),
            companionMood: String(msg.companionMood || 'attentive'),
            intensity: Number(msg.intensity || 0.75),
            at: Number(msg.at || Date.now()),
          };
          setEmotionalResonance(resState);
          if (resonanceClearTimerRef.current) clearTimeout(resonanceClearTimerRef.current);
          resonanceClearTimerRef.current = setTimeout(() => setEmotionalResonance(null), 3400);

          const cueToReaction: Record<string, NonVerbalReactionType> = {
            laughter: 'laughter',
            gasp: 'gasp',
            sigh: 'sigh',
            hum: 'hum',
            teasing: 'teasing',
          };
          if (cueToReaction[resState.cue]) {
            triggerNonVerbalReaction(cueToReaction[resState.cue]);
          }
        }

        if (msg.type === 'coProcessorStatus') {
          setCoProcessorStatus(msg.status || null);
          if (statusClearTimerRef.current) clearTimeout(statusClearTimerRef.current);
          if (msg.status) {
            statusClearTimerRef.current = setTimeout(() => setCoProcessorStatus(null), 3500);
          }
        }

        if (msg.type === 'autoMemoryUpdated' && msg.memory) {
          memoryRef.current = msg.memory;
          window.dispatchEvent(new CustomEvent('companion-auto-memory-updated', {
            detail: { memory: msg.memory, snippet: msg.snippet || '' }
          }));
        }

        if (msg.type === 'error') {
          setIsThinking(false);
          console.warn("Server Live message:", msg.message);
          setError(msg.message || "Voice session encountered an issue.");
          disconnect();
        }
      };

      ws.onclose = () => {
        disconnect();
      };

      ws.onerror = (err) => {
        console.warn("WebSocket error occurred", err);
        setError("Connection failed. Tap Start Voice Call to retry.");
        disconnect();
      };

    } catch (e: any) {
      console.warn("Connection setup error:", e);
      setError(e?.message || "Failed to start audio session.");
      disconnect();
    }
  }, [disconnect, isConnecting, stopPlayback, triggerNonVerbalReaction, triggerNonVerbalReactionSeries]);

  const sendTextMessage = useCallback((text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    // Immediately interrupt any ongoing long story / continuous song before sending the new message
    if ((playerRef.current?.getIsPlaying() ?? false) || isSpeakingRef.current) {
      stopPlayback();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ interrupted: true }));
        } catch (e) {}
      }
    }
    setTranscripts(prev => [
      ...prev,
      { role: 'user', text: cleanText, id: Date.now() + Math.random() }
    ]);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ text: cleanText }));
      } catch (e) {}
    } else {
      pendingTextQueueRef.current.push(cleanText);
    }
  }, [stopPlayback]);

  const switchVoice = useCallback((newVoice: string) => {
    const safeVoice = enforceFemaleVoice(newVoice);
    voiceRef.current = safeVoice;
    voiceVerifyRetriesRef.current = 0;
    setVoiceVerificationStatus('pending');
    stopPlayback();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: safeVoice,
          persona: personaRef.current,
          memory: memoryRef.current,
          accent: accentRef.current,
          forceRestart: true,
          strictVoiceVerify: true,
        }));
      } catch (e) {}
    }
  }, [stopPlayback]);

  const switchAccent = useCallback((newAccent: string) => {
    const validAccents = ACCENT_OPTIONS.map(a => a.id);
    const normalized = (newAccent || '').toLowerCase();
    const validatedAccent = validAccents.includes(normalized) ? normalized : 'american';

    accentRef.current = validatedAccent;
    stopPlayback();

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: personaRef.current,
          memory: memoryRef.current,
          accent: validatedAccent,
          forceRestart: true,
          enforcePhonetics: true,
        }));
      } catch (e) {
        console.error("Failed to enforce accent change", e);
      }
    }
  }, [stopPlayback]);

  const switchPersona = useCallback((newPersona: string) => {
    const cleanPersona = newPersona.trim();
    personaRef.current = cleanPersona;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: enforceFemaleVoice(voiceRef.current),
          persona: cleanPersona,
          memory: memoryRef.current,
          accent: accentRef.current,
          forceRestart: true,
        }));
      } catch (e) {}
    }
  }, []);

  const switchMemory = useCallback((newMemory: string) => {
    memoryRef.current = newMemory;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: personaRef.current,
          memory: newMemory,
          accent: accentRef.current,
        }));
      } catch (e) {}
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    isConnected,
    isConnecting,
    isSpeaking,
    isThinking,
    isUserTalking,
    volume,
    micVolume,
    isMuted,
    toggleMute,
    error,
    connect,
    disconnect,
    stopPlayback,
    interruptCompanion,
    transcripts,
    sendTextMessage,
    switchVoice,
    switchAccent,
    switchPersona,
    switchMemory,
    coProcessorStatus,
    lastUserVocalCue,
    emotionalResonance,
    nonVerbalReaction,
    appliedSessionVoice,
    voiceVerificationStatus,
    voiceAnalyzer: analyzerRef.current,
  };
}
