import { useState, useRef, useEffect, useCallback } from 'react';
import { StreamingPCMPlayer } from '../audioUtils';
import { VoiceEmotionAnalyzer } from '../services/voiceEmotionAnalyzer';

interface TranscriptItem {
  id: number;
  role: 'user' | 'model';
  text: string;
}

interface UseKindroidVoiceOptions {
  apiKey: string;
  aiId: string;
  voice: string;
  accent: string;
  onCompanionMessage?: (msg: string) => void;
}

// Strict female-only voice profile sanitizer
function enforceFemaleVoice(input?: string): string {
  if (!input) return 'NySnOmeQIeaUH8egRnrQ'; // Raven (Female)
  const clean = input.trim().toLowerCase();
  if (['puck', 'charon', 'fenrir', 'orion', 'adam', 'antoni', 'arnold', 'josh', 'sam', 'george', 'marcus'].includes(clean)) {
    return 'NySnOmeQIeaUH8egRnrQ';
  }
  return input;
}

export function useKindroidVoice({
  apiKey,
  aiId,
  voice,
  accent,
  onCompanionMessage
}: UseKindroidVoiceOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isUserTalking, setIsUserTalking] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [volume, setVolume] = useState(0);
  const [micVolume, setMicVolume] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);

  // Web Audio & PCM Player
  const pcmPlayerRef = useRef<StreamingPCMPlayer | null>(null);
  const analyzerRef = useRef<VoiceEmotionAnalyzer>(new VoiceEmotionAnalyzer());
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micAnimFrameRef = useRef<number | null>(null);

  // Playback session token to completely eliminate dual-voice overlap
  const playbackSessionIdRef = useRef(0);

  // Native MediaRecorder for zero-beep continuous voice capture
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const isRecordingSpeechRef = useRef(false);
  const speechStartTimeRef = useRef(0);
  const silenceTimerRef = useRef<any>(null);

  const isSpeakingRef = useRef(false);
  const isConnectedRef = useRef(false);
  isConnectedRef.current = isConnected;

  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;

  const isSendingRef = useRef(false);
  const lastSendTimeRef = useRef(0);

  const apiKeyRef = useRef(apiKey);
  apiKeyRef.current = apiKey;
  const aiIdRef = useRef(aiId);
  aiIdRef.current = aiId;
  const voiceRef = useRef(enforceFemaleVoice(voice));
  voiceRef.current = enforceFemaleVoice(voice);
  const accentRef = useRef(accent);
  accentRef.current = accent;

  // Stop active audio
  const stopPlayback = useCallback(() => {
    playbackSessionIdRef.current++;
    if (pcmPlayerRef.current) {
      pcmPlayerRef.current.stop();
    }
    setIsSpeaking(false);
    isSpeakingRef.current = false;
    setVolume(0);
  }, []);

  const interruptCompanion = useCallback(() => {
    stopPlayback();
  }, [stopPlayback]);

  const toggleMute = useCallback(() => {
    setIsMuted(prev => {
      const next = !prev;
      if (micStreamRef.current) {
        micStreamRef.current.getAudioTracks().forEach(track => {
          track.enabled = !next;
        });
      }
      return next;
    });
  }, []);

  // Play neural audio chunk or request neural TTS synthesis if missing (strictly single-stream)
  const playNeuralAudio = useCallback(async (audioBase64?: string | null, textFallback?: string) => {
    if (!pcmPlayerRef.current) return;
    
    const sessionId = ++playbackSessionIdRef.current;
    if (pcmPlayerRef.current) {
      pcmPlayerRef.current.stop();
    }

    if (audioBase64) {
      if (sessionId !== playbackSessionIdRef.current) return;
      setIsSpeaking(true);
      isSpeakingRef.current = true;
      pcmPlayerRef.current.resume();
      await pcmPlayerRef.current.playEncodedAudio(audioBase64);
      return;
    }

    if (textFallback) {
      try {
        const ttsRes = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: textFallback,
            voice: enforceFemaleVoice(voiceRef.current)
          })
        });
        if (sessionId !== playbackSessionIdRef.current) return;
        if (ttsRes.ok) {
          const ttsData = await ttsRes.json();
          if (sessionId !== playbackSessionIdRef.current) return;
          if (ttsData.audio) {
            setIsSpeaking(true);
            isSpeakingRef.current = true;
            pcmPlayerRef.current.resume();
            await pcmPlayerRef.current.playEncodedAudio(ttsData.audio);
          }
        }
      } catch (e) {
        console.warn('Neural TTS fallback error:', e);
      }
    }
  }, []);

  // Send text directly to Kindroid AI and play response audio
  const sendTextMessage = useCallback(async (text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    if (isSendingRef.current && Date.now() - lastSendTimeRef.current < 120000) {
      return;
    }

    isSendingRef.current = true;
    lastSendTimeRef.current = Date.now();
    setIsThinking(true);
    setError(null);

    // Add user message to transcript (except initial system call ping)
    if (cleanText.toLowerCase() !== 'voice call') {
      const userItem: TranscriptItem = {
        id: Date.now(),
        role: 'user',
        text: cleanText
      };
      setTranscripts(prev => [...prev, userItem]);
    }

    try {
      const res = await fetch('/api/kindroid/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: apiKeyRef.current,
          aiId: aiIdRef.current,
          message: cleanText,
          voice: enforceFemaleVoice(voiceRef.current),
          accent: accentRef.current,
          synthesizeAudio: true
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Kindroid returned status ${res.status}`);
      }

      const data = await res.json();
      if (data.text) {
        analyzerRef.current.updateTranscriptContext(data.text);
        const aiItem: TranscriptItem = {
          id: Date.now() + 1,
          role: 'model',
          text: data.text
        };
        setTranscripts(prev => [...prev, aiItem]);

        window.dispatchEvent(new CustomEvent('ai-transcript-update', { 
          detail: { role: 'model', text: data.text, fullTranscript: data.text } 
        }));

        if (onCompanionMessage) {
          onCompanionMessage(data.text);
        }

        const speechToPlay = data.cleanSpokenText || data.text;
        await playNeuralAudio(data.audio, speechToPlay);
      }
    } catch (err: any) {
      console.error('Kindroid message error:', err);
      setError(err.message || 'Failed to communicate with Kindroid');
    } finally {
      setIsThinking(false);
      isSendingRef.current = false;
    }
  }, [onCompanionMessage, playNeuralAudio]);

  // Transcribe recorded audio blob via fast backend STT (Gemini 3.8 Flash)
  const processRecordedAudio = useCallback(async (blob: Blob) => {
    if (blob.size < 1200) return; // Ignore accidental micro-clicks/noise

    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const result = reader.result as string;
        if (!result) return;
        const base64Data = result.split(',')[1];
        const mimeType = blob.type || 'audio/webm';

        try {
          const sttRes = await fetch('/api/stt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64Data, mimeType })
          });

          if (sttRes.ok) {
            const sttData = await sttRes.json();
            const transcript = (sttData.transcript || '').trim();
            if (transcript && transcript.length > 1 && !isSendingRef.current) {
              sendTextMessage(transcript);
            }
          }
        } catch (sttErr) {
          console.warn('Speech transcription request error:', sttErr);
        }
      };
      reader.readAsDataURL(blob);
    } catch (err) {
      console.warn('Failed to read recorded audio blob:', err);
    }
  }, [sendTextMessage]);

  // Setup Live Microphone and Native Audio Monitoring
  const startMicrophonePipeline = useCallback((stream: MediaStream) => {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const micCtx = new AudioContextClass();
      micAudioCtxRef.current = micCtx;

      const source = micCtx.createMediaStreamSource(stream);
      const analyser = micCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.3;
      source.connect(analyser);
      micAnalyserRef.current = analyser;

      // Setup MediaRecorder
      let mimeType = 'audio/webm;codecs=opus';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      }

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        if (audioChunksRef.current.length > 0) {
          const recordedBlob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          audioChunksRef.current = [];
          processRecordedAudio(recordedBlob);
        }
      };

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      let consecutiveSpeechFrames = 0;
      let consecutiveSilenceFrames = 0;

      const monitorAudioLevel = () => {
        if (!micAnalyserRef.current) return;
        micAnalyserRef.current.getByteFrequencyData(dataArray);

        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const avg = sum / bufferLength;
        const normalizedVol = Math.min(1, avg / 45);
        setMicVolume(normalizedVol);

        // Check if companion is speaking
        const isCompanionActive = isSpeakingRef.current || (pcmPlayerRef.current?.getIsPlaying() ?? false);

        if (isCompanionActive || isMutedRef.current || !isConnectedRef.current) {
          if (isRecordingSpeechRef.current && recorder.state === 'recording') {
            try { recorder.stop(); } catch (e) {}
            isRecordingSpeechRef.current = false;
            setIsUserTalking(false);
          }
          micAnimFrameRef.current = requestAnimationFrame(monitorAudioLevel);
          return;
        }

        const isAboveSpeechThreshold = normalizedVol > 0.035;

        if (isAboveSpeechThreshold) {
          consecutiveSpeechFrames++;
          consecutiveSilenceFrames = 0;

          if (consecutiveSpeechFrames >= 2) {
            setIsUserTalking(true);

            if (!isRecordingSpeechRef.current) {
              isRecordingSpeechRef.current = true;
              speechStartTimeRef.current = Date.now();
              audioChunksRef.current = [];
              if (recorder.state !== 'recording') {
                try {
                  recorder.start(100);
                } catch (recErr) {
                  console.warn('Recorder start error:', recErr);
                }
              }
            }

            if (silenceTimerRef.current) {
              clearTimeout(silenceTimerRef.current);
              silenceTimerRef.current = null;
            }
          }
        } else {
          consecutiveSilenceFrames++;
          consecutiveSpeechFrames = 0;

          if (isRecordingSpeechRef.current && consecutiveSilenceFrames > 8) {
            if (!silenceTimerRef.current) {
              silenceTimerRef.current = setTimeout(() => {
                if (isRecordingSpeechRef.current && recorder.state === 'recording') {
                  const speechDuration = Date.now() - speechStartTimeRef.current;
                  try {
                    recorder.stop();
                  } catch (e) {}
                  isRecordingSpeechRef.current = false;
                  setIsUserTalking(false);

                  // Only process if user spoke for at least 350ms
                  if (speechDuration < 350) {
                    audioChunksRef.current = [];
                  }
                }
                silenceTimerRef.current = null;
              }, 750);
            }
          }
        }

        micAnimFrameRef.current = requestAnimationFrame(monitorAudioLevel);
      };

      monitorAudioLevel();
    } catch (err) {
      console.warn('Error starting microphone pipeline:', err);
    }
  }, [processRecordedAudio]);

  // Connect Voice Call
  const connect = useCallback(async () => {
    if (isConnectedRef.current || isConnecting) return;
    setIsConnecting(true);
    setError(null);

    try {
      // 1. Initialize Web Audio Streaming PCM Player synchronously before await to unlock audio hardware
      if (!pcmPlayerRef.current) {
        const player = new StreamingPCMPlayer();
        player.onVolume = (v) => setVolume(v);
        player.onSpeaking = (spk) => {
          setIsSpeaking(spk);
          isSpeakingRef.current = spk;
        };
        pcmPlayerRef.current = player;
        if (player.getAnalyser()) {
          analyzerRef.current.attachAnalyser(player.getAnalyser()!);
        }
      }
      pcmPlayerRef.current.resume();

      // 2. Open microphone stream
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      micStreamRef.current = stream;

      // 3. Start zero-beep native speech capture
      startMicrophonePipeline(stream);

      setIsConnected(true);
      isConnectedRef.current = true;
      setIsConnecting(false);

      // 4. Trigger initial greeting to engage voice call immediately
      setTimeout(() => {
        sendTextMessage("Voice Call");
      }, 350);
    } catch (err: any) {
      console.error('Failed to start Kindroid voice session:', err);
      setError(err.message || 'Microphone access denied');
      setIsConnecting(false);
      setIsConnected(false);
      isConnectedRef.current = false;
    }
  }, [isConnecting, startMicrophonePipeline, sendTextMessage]);

  // Disconnect Voice Call
  const disconnect = useCallback(() => {
    stopPlayback();

    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    if (mediaRecorderRef.current) {
      if (mediaRecorderRef.current.state === 'recording') {
        try { mediaRecorderRef.current.stop(); } catch (e) {}
      }
      mediaRecorderRef.current = null;
    }
    audioChunksRef.current = [];
    isRecordingSpeechRef.current = false;

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach(t => t.stop());
      micStreamRef.current = null;
    }

    if (micAudioCtxRef.current) {
      micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }

    if (micAnimFrameRef.current) {
      cancelAnimationFrame(micAnimFrameRef.current);
      micAnimFrameRef.current = null;
    }

    setIsConnected(false);
    isConnectedRef.current = false;
    setIsConnecting(false);
    setIsUserTalking(false);
    setMicVolume(0);
  }, [stopPlayback]);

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
    isUserTalking,
    isThinking,
    volume,
    micVolume,
    isMuted,
    error,
    transcripts,
    connect,
    disconnect,
    sendTextMessage,
    toggleMute,
    interruptCompanion,
    setTranscripts,
    voiceAnalyzer: analyzerRef.current
  };
}
