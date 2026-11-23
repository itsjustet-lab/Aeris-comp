const fs = require('fs');
let code = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf-8');

// Fix 1: Stop dropping packets to keep Gemini Stream alive (Noise Gate fix)
code = code.replace(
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
              }`,
  `              // Keep user speaking meter responsive
              // Lower threshold slightly to 0.008 so normal speech is caught, but background hum is ignored.
              const isTalkingNow = rms > 0.008;
              if (isTalkingNow) {
                silenceCount = 0;
                setIsUserTalking(true);
              } else {
                silenceCount++;
                if (silenceCount > 15) { // Debounce to smooth out clipping/interruptions
                  setIsUserTalking(false);
                }
              }

              // Apply a software Noise Gate so we don't send background noise to Gemini Live.
              // CRITICAL: We MUST continuously send audio frames to keep the Gemini stream alive.
              // Dropping frames causes the AI to desync and stop responding. 
              // Instead of dropping frames, we zero out the PCM data during silence.
              let pcmToSend = rawPcm;
              if (silenceCount > 15) {
                pcmToSend = new Float32Array(rawPcm.length); // Send pure silence (zeros)
              }

              const downsampled = audioCtx.sampleRate === 16000 ? pcmToSend : resampleFloat32(pcmToSend, audioCtx.sampleRate, 16000);
              const base64 = pcmToBase64(downsampled);
              if (base64) {
                try {
                  ws.send(JSON.stringify({ audio: base64 }));
                } catch (err) {}
              }`
);

// Fix 2: Add Real-Person Dialect Engine to switchAccent
const switchAccentSearch = `  const switchAccent = useCallback((newAccent: string) => {
    // VALIDATION LAYER: Ensure only supported dialects are passed and enforce phonetic strictness
    const validAccents = ['latina', 'african-american'];
    const validatedAccent = validAccents.includes(newAccent.toLowerCase()) ? newAccent.toLowerCase() : 'latina';
    
    accentRef.current = validatedAccent;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        // We explicitly trigger a re-initialization of the Live Session
        // to strictly enforce the phonetic characteristics and intonational patterns
        // associated with the selected dialect.
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: personaRef.current,
          memory: memoryRef.current,
          accent: validatedAccent,
          enforcePhonetics: true // Strict dialect flag
        }));
      } catch (e) {
        console.error("Failed to enforce accent validation layer", e);
      }
    }
  }, []);`;

const switchAccentReplace = `  const switchAccent = useCallback((newAccent: string) => {
    // VALIDATION LAYER: Ensure only supported dialects are passed and enforce phonetic strictness
    const validAccents = ['latina', 'african-american'];
    const validatedAccent = validAccents.includes(newAccent.toLowerCase()) ? newAccent.toLowerCase() : 'latina';
    
    accentRef.current = validatedAccent;

    // REAL-PERSON DIALECT ENGINE: Enforce phonetics and non-standard grammatical structure
    // by prepending a strict instruction to prioritize natural, conversational cadence over formal grammar.
    const enginePrefix = \`[REAL-PERSON DIALECT ENGINE: Automatically adjust pronunciation and vocabulary based on the active accent. Maintain a conversational, realistic tone and style. Do NOT use perfect, robotic grammar. Embrace authentic phrasing.]\\n\\n\`;
    const cleanPersona = personaRef.current.replace(/\\[REAL-PERSON DIALECT ENGINE.*?\\]\\n\\n/g, '');
    const enhancedPersona = enginePrefix + cleanPersona;
    
    personaRef.current = enhancedPersona;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        // We explicitly trigger a re-initialization of the Live Session
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: enhancedPersona,
          memory: memoryRef.current,
          accent: validatedAccent,
          enforcePhonetics: true // Strict dialect flag
        }));
      } catch (e) {
        console.error("Failed to enforce accent validation layer", e);
      }
    }
  }, []);`;

code = code.replace(switchAccentSearch, switchAccentReplace);

fs.writeFileSync('src/hooks/useLiveVoice.ts', code);
