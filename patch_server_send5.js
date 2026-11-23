import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
`             session.send({ realtimeInput: { mediaChunks: [{ mimeType: "audio/pcm;rate=16000", data: audio }] } });`,
`             session.sendRealtimeInput({ mediaChunks: [{ mimeType: "audio/pcm;rate=16000", data: audio }] });`
);
code = code.replace(
`             session.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });`,
`             session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });`
);

fs.writeFileSync('server.ts', code);
