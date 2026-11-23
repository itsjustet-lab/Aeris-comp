const fs = require('fs');
let code = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf-8');

// Fix 1 & 3: Noise gate + switchPersona enhancement
code = code.replace(
  `              // Keep user speaking meter responsive
              const isTalkingNow = rms > 0.003;
              if (isTalkingNow) {
                silenceCount = 0;
                setIsUserTalking(true);
              } else {
                silenceCount++;
                if (silenceCount > 4) {
                  setIsUserTalking(false);
                }
              }

              // Stream mic audio continuously to Gemini Live (downsampled to 16kHz linear PCM).
              // Native echoCancellation in getUserMedia combined with Gemini's built-in VAD
              // handles turn-taking accurately without software gating locks.
              const downsampled = audioCtx.sampleRate === 16000 ? rawPcm : resampleFloat32(rawPcm, audioCtx.sampleRate, 16000);
              const base64 = pcmToBase64(downsampled);
              if (base64) {
                try {
                  ws.send(JSON.stringify({ audio: base64 }));
                } catch (err) {}
              }`,
  `              // Keep user speaking meter responsive
              // Increased threshold from 0.003 to 0.015 to prevent background noise from interrupting the AI.
              const isTalkingNow = rms > 0.015;
              if (isTalkingNow) {
                silenceCount = 0;
                setIsUserTalking(true);
              } else {
                silenceCount++;
                if (silenceCount > 15) { // Increased debounce to smooth out clipping/interruptions
                  setIsUserTalking(false);
                }
              }

              // Apply a software Noise Gate so we don't send background noise to Gemini Live.
              // Sending continuous background noise causes the model to prematurely cut off its own speech.
              const downsampled = audioCtx.sampleRate === 16000 ? rawPcm : resampleFloat32(rawPcm, audioCtx.sampleRate, 16000);
              
              if (silenceCount <= 15) {
                const base64 = pcmToBase64(downsampled);
                if (base64) {
                  try {
                    ws.send(JSON.stringify({ audio: base64 }));
                  } catch (err) {}
                }
              }`
);

code = code.replace(
  `  const switchPersona = useCallback((newPersona: string) => {
    personaRef.current = newPersona;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: newPersona,
          memory: memoryRef.current,
          accent: accentRef.current,
        }));
      } catch (e) {}
    }
  }, []);`,
  `  const switchPersona = useCallback((newPersona: string) => {
    // Prepend a 'Real-Person Dialect Engine' system instruction to automatically adjust pronunciation
    // based on the selected accent, ensuring it maintains a conversational, realistic tone and style
    // rather than perfect robotic grammar.
    const enginePrefix = \`[REAL-PERSON DIALECT ENGINE: Automatically adjust pronunciation and vocabulary based on the active accent. Maintain a conversational, realistic tone and style. Do NOT use perfect, robotic grammar. Embrace authentic phrasing.]\\n\\n\`;
    const enhancedPersona = enginePrefix + newPersona;
    
    personaRef.current = enhancedPersona;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: enhancedPersona,
          memory: memoryRef.current,
          accent: accentRef.current,
        }));
      } catch (e) {}
    }
  }, []);`
);

fs.writeFileSync('src/hooks/useLiveVoice.ts', code);
