const fs = require('fs');
let code = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf-8');

const oldCode = `              // Apply a software Noise Gate so we don't send background noise to Gemini Live.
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
              }`;

const newCode = `              // Stream raw microphone audio continuously to Gemini Live.
              // We removed the manual noise gate/silence zeroing because abruptly cutting the waveform to zero
              // causes audio clipping/popping ("bad reception" effect) on the backend.
              // Gemini's native Voice Activity Detection (VAD) is designed to handle natural background noise organically.
              const downsampled = audioCtx.sampleRate === 16000 ? rawPcm : resampleFloat32(rawPcm, audioCtx.sampleRate, 16000);
              const base64 = pcmToBase64(downsampled);
              if (base64) {
                try {
                  ws.send(JSON.stringify({ audio: base64 }));
                } catch (err) {}
              }`;

code = code.replace(oldCode, newCode);
fs.writeFileSync('src/hooks/useLiveVoice.ts', code);
