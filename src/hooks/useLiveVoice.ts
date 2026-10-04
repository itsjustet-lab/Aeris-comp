import { useState, useRef, useEffect, useCallback } from 'react';
import { pcmToBase64, StreamingPCMPlayer } from '../audioUtils';
import { VoiceEmotionAnalyzer, FacialAnimationRig } from '../services/voiceEmotionAnalyzer';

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
  // Strip any accidental male voice identifier
  if (['puck', 'charon', 'fenrir', 'orion', 'adam', 'antoni', 'arnold', 'josh', 'sam', 'george', 'marcus'].includes(clean)) {
    return 'Sulafat';
  }
  return input;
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
  const [isUserTalking, setIsUserTalking] = useState(false);
  const [volume, setVolume] = useState(0);
  const [micVolume, setMicVolume] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<Array<{ role: 'user' | 'model'; text: string; id: number }>>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<StreamingPCMPlayer | null>(null);
  const analyzerRef = useRef<VoiceEmotionAnalyzer>(new VoiceEmotionAnalyzer());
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

  const stopPlayback = useCallback(() => {
    if (playerRef.current) {
      playerRef.current.stop();
    }
    setIsSpeaking(false);
    isSpeakingRef.current = false;
    setVolume(0);
  }, []);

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

    const socket = wsRef.current;
    wsRef.current = null;
    if (socket) { socket.onclose = null; socket.onerror = null; socket.onmessage = null; socket.onopen = null; if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({type:'close'})); socket.close(); }

    setIsConnected(false);
    setIsConnecting(false);
    setIsSpeaking(false);
    isSpeakingRef.current = false;
    setIsUserTalking(false);
    setVolume(0);
    setMicVolume(0);
  }, []);

  const connect = useCallback(async () => {
    if (isConnecting) return;
    if (wsRef.current) {
      disconnect();
    }

    setIsConnecting(true);
    setError(null);
    hasSentInitialGreetingRef.current = false;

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

      let upstreamReady = false;
      let pendingMic: MediaStream | null = null;
      const wireMicStream = (stream: MediaStream) => {
        if (wsRef.current !== ws || !audioCtx || audioCtx.state === 'closed') { stream.getTracks().forEach(track => track.stop()); return; }
        mediaStreamRef.current = stream;
        if (!upstreamReady) {pendingMic = stream; return;}
        try {
          mediaStreamRef.current = stream;
          const micSource = audioCtx.createMediaStreamSource(stream);

          const micAnalyser = audioCtx.createAnalyser();
          micAnalyser.fftSize = 256;
          micAnalyser.smoothingTimeConstant = 0.3;
          micSource.connect(micAnalyser);

          const updateMicMeter = () => {
            if (!mediaStreamRef.current) return;
            if (isMutedRef.current) {
              setMicVolume(0);
              setIsUserTalking(false);
            } else {
              const data = new Uint8Array(micAnalyser.frequencyBinCount);
              micAnalyser.getByteFrequencyData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i++) {
                sum += data[i];
              }
              const avg = sum / (data.length * 255);
              setMicVolume(Math.min(avg * 4.5, 1.0));
            }
            micAnimFrameRef.current = requestAnimationFrame(updateMicMeter);
          };
          micAnimFrameRef.current = requestAnimationFrame(updateMicMeter);

          const processor = audioCtx.createScriptProcessor(2048, 1, 1);
          processorRef.current = processor;

          let silenceCount = 0;
          let bargeInCount = 0;
          let hasSpokenInTurn = false;
          let lastAiSpokeTime = 0;
          let pcmBuffer: Float32Array = new Float32Array(0);

          processor.onaudioprocess = (e) => {
            if (ws.readyState !== WebSocket.OPEN || !audioCtx) return;
            if (audioCtx.state === 'suspended') {
              audioCtx.resume().catch(() => {});
            }
            if (isMutedRef.current) {
              setIsUserTalking(false);
              return;
            }

            const rawPcm = e.inputBuffer.getChannelData(0);

            let sumSq = 0;
            for (let i = 0; i < rawPcm.length; i++) {
              sumSq += rawPcm[i] * rawPcm[i];
            }
            const rms = Math.sqrt(sumSq / rawPcm.length);

            const isAiSpeaking = (playerRef.current?.getIsPlaying() ?? false);
            const now = Date.now();
            if (isAiSpeaking) {
              lastAiSpokeTime = now;
            }

            const isEchoCooldown = isAiSpeaking || (now - lastAiSpokeTime < 400);

            if (isAiSpeaking) {
              if (rms > 0.12) {
                bargeInCount++;
                if (bargeInCount >= 6) {
                  interruptCompanion();
                  bargeInCount = 0;
                }
              } else {
                bargeInCount = 0;
              }
            }

            const isTalkingNow = !isEchoCooldown && (rms > 0.008);
            if (isTalkingNow) {
              silenceCount = 0;
              hasSpokenInTurn = true;
              setIsUserTalking(true);
            } else {
              silenceCount++;
              if (silenceCount > 25) {
                setIsUserTalking(false);
                hasSpokenInTurn = false;
              }
            }

            if (!isEchoCooldown) {
              const downsampled = audioCtx.sampleRate === 16000 ? rawPcm : resampleFloat32(rawPcm, audioCtx.sampleRate, 16000);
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
                    ws.send(JSON.stringify({ audio: base64 }));
                  } catch (err) {}
                }
              }
            } else {
              pcmBuffer = new Float32Array(0);
            }
          };

          (window as any).__activeAudioProcessor = processor;

          const silenceGain = audioCtx.createGain();
          silenceGain.gain.value = 0;
          micSource.connect(processor);
          processor.connect(silenceGain);
          silenceGain.connect(audioCtx.destination);
        } catch (err) {
          console.warn("Error setting up audio processor:", err);
          setError("Microphone audio could not start. End the call and try again.");
          disconnect();
        }
      };

      // 2. Parallel mic acquisition - will wire to processor as soon as granted
      if (navigator?.mediaDevices?.getUserMedia) {
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        }).then((st) => {
          wireMicStream(st);
        }).catch((err) => {
          if (wsRef.current !== ws) return;
          setError("Allow microphone permission and try again.");
          disconnect();
        });
      }

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        setError(null);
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
            temperature: 0.5,
            topP: 0.85,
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
          upstreamReady = true;
          if (!hasSentInitialGreetingRef.current) {
            hasSentInitialGreetingRef.current = true;
            ws.send(JSON.stringify({ userText: 'The voice call has started. Greet me briefly in your configured persona, then listen.' }));
          }
          setIsConnected(true);
          setIsConnecting(false);
          if (pendingMic) {const stream = pendingMic; pendingMic = null; wireMicStream(stream);}
          if (connectTimeoutRef.current) {
            clearTimeout(connectTimeoutRef.current);
            connectTimeoutRef.current = null;
          }
          // Explicitly ensure AudioContext is resumed for web audio graph
          if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
        }

        if (msg.interrupted) {
          stopPlayback();
        }

        if (msg.type === 'transcript') {
          if (msg.text) {
            analyzerRef.current.updateTranscriptContext(msg.text);
          }
          if (msg.text && !msg.isChunk) {
            setTranscripts(prev => [
              ...prev,
              { role: msg.role, text: msg.text, id: Date.now() + Math.random() }
            ]);
            window.dispatchEvent(new CustomEvent('ai-transcript-update', { 
              detail: { role: msg.role, text: msg.text, fullTranscript: msg.text } 
            }));
          }
        }

        if (msg.audio && playerRef.current) {
          playerRef.current.pushChunk(msg.audio);
        }



        if (msg.type === 'error') {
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
  }, [disconnect, isConnecting, stopPlayback]);

  const sendTextMessage = useCallback((text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ text: cleanText }));
        setTranscripts(prev => [
          ...prev,
          { role: 'user', text: cleanText, id: Date.now() + Math.random() }
        ]);
      } catch (e) {}
    }
  }, []);

  const switchVoice = useCallback((newVoice: string) => {
    voiceRef.current = newVoice;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: newVoice,
          persona: personaRef.current,
          memory: memoryRef.current,
          accent: accentRef.current,
          forceRestart: true,
        }));
      } catch (e) {}
    }
  }, []);

  const switchAccent = useCallback((newAccent: string) => {
    // VALIDATION LAYER: Ensure only supported dialects are passed and enforce phonetic strictness
    const validAccents = ['latina', 'african-american'];
    const validatedAccent = validAccents.includes(newAccent.toLowerCase()) ? newAccent.toLowerCase() : 'latina';
    
    accentRef.current = validatedAccent;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        // We explicitly trigger a re-initialization of the Live Session
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: personaRef.current,
          memory: memoryRef.current,
          accent: validatedAccent,
          forceRestart: true,
          enforcePhonetics: true // Strict dialect flag
        }));
      } catch (e) {
        console.error("Failed to enforce accent validation layer", e);
      }
    }
  }, []);

  const switchPersona = useCallback((newPersona: string) => {
    // Direct persona injection without mediated censorship wrappers or artificial prefixes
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
          temperature: 0.65,
          topP: 0.95,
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
    voiceAnalyzer: analyzerRef.current,
  };
}
