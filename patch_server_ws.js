import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

// Replace await ai.live.connect with a promise
code = code.replace(
  /const session = await ai\.live\.connect\(\{([\s\S]+?)\}\);/g,
  `const sessionPromise = ai.live.connect({$1});`
);

// Replace session usage with sessionPromise.then
code = code.replace(
  /session\.sendRealtimeInput/g,
  `sessionPromise.then(session => session.sendRealtimeInput`
);
code = code.replace(
  /\{ audio: \{ data: audio, mimeType: "audio\/pcm;rate=16000" \} \}\);/g,
  `{ audio: { data: audio, mimeType: "audio/pcm;rate=16000" } }));`
);
code = code.replace(
  /\{ text: text \}\);/g,
  `{ text: text }));`
);

// Replace if (session) with sessionPromise
code = code.replace(
  /if \(session\) \{/g,
  `if (sessionPromise) {`
);

fs.writeFileSync('server.ts', code);
