import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
  /sessionPromise\.then\(session => session\.sendRealtimeInput\(\{ audio: \{ data: audio, mimeType: "audio\/pcm;rate=16000" \} \}\)\);/g,
  `sessionPromise.then(session => session.sendRealtimeInput({ mediaChunks: [{ data: audio, mimeType: "audio/pcm;rate=16000" }] })).catch(err => fs.appendFileSync('/tmp/live-error.log', err.toString() + '\\n'));`
);

code = code.replace(
  /sessionPromise\.then\(session => session\.sendRealtimeInput\(\{ text: text \}\)\);/g,
  `sessionPromise.then(session => session.sendClientContent({ turns: [{ role: "user", parts: [{ text: text }] }], turnComplete: true })).catch(err => fs.appendFileSync('/tmp/live-error.log', err.toString() + '\\n'));`
);

fs.writeFileSync('server.ts', code);
