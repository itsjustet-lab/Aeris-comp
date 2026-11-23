import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
`             session.sendRealtimeInput({ mediaChunks: [{ mimeType: "audio/pcm;rate=16000", data: audio }] });`,
`             session.sendRealtimeInput({ audio: { mimeType: "audio/pcm;rate=16000", data: audio } });`
);

fs.writeFileSync('server.ts', code);
