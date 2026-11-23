import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
/session\.send\(\{ realtimeInput: \{ mediaChunks: \[\{ data: audio, mimeType: "audio\/pcm;rate=16000" \}\] \} \}\);/g,
'session.sendRealtimeInput({ audio: { data: audio, mimeType: "audio/pcm;rate=16000" } });'
);

code = code.replace(
/session\.send\(\{ clientContent: \{ turns: \[\{ role: "user", parts: \[\{ text \}\] \}\], turnComplete: true \} \}\);/g,
'session.sendRealtimeInput({ text: text });'
);

fs.writeFileSync('server.ts', code);
