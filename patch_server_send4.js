import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
`             session.sendRealtimeInput([{ mimeType: "audio/pcm;rate=16000", data: audio }]);`,
`             session.send({ realtimeInput: { mediaChunks: [{ mimeType: "audio/pcm;rate=16000", data: audio }] } });`
);
code = code.replace(
`             session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });`,
`             session.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });`
);

// Wait, the SDK has `.send(message: string)`? Let's check `send()` signature.
// Wait, actually earlier I saw `send(message: string): void;` inside genai.d.ts?
fs.writeFileSync('server.ts', code);
