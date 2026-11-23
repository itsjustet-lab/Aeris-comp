import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
  /sessionPromise\.then\(session => session\.sendRealtimeInput\(\{ mediaChunks: \[\{ data: audio, mimeType: "audio\/pcm;rate=16000" \}\] \}\)\)/g,
  `sessionPromise.then(session => session.sendRealtimeInput({ media: { data: audio, mimeType: "audio/pcm;rate=16000" } }))`
);

fs.writeFileSync('server.ts', code);
