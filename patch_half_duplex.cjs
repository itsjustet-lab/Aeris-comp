const fs = require('fs');
let code = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf8');

const target = `        processor.onaudioprocess = (e) => {
          if (ws.readyState === WebSocket.OPEN) {
            const rawPcm = e.inputBuffer.getChannelData(0);`;

const replacement = `        processor.onaudioprocess = (e) => {
          if (ws.readyState === WebSocket.OPEN) {
            // Half-duplex: if AI is scheduled to play or currently playing, do not send user audio
            // This completely eliminates echo bleed causing false interruptions
            const now = outputAudioCtxRef.current?.currentTime || 0;
            if (activeSourcesRef.current.length > 0 || nextStartTimeRef.current > now) {
              return;
            }
            const rawPcm = e.inputBuffer.getChannelData(0);`;

if (code.includes(target)) {
  code = code.split(target).join(replacement);
  fs.writeFileSync('src/hooks/useLiveVoice.ts', code);
  console.log("Successfully patched half-duplex.");
} else {
  console.log("Failed to find target in useLiveVoice.ts");
}
