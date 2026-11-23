import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
/systemInstruction: \{ parts: \[\{ text: systemInstruction \}\] \}/,
`systemInstruction: systemInstruction`
);
code = code.replace(
/responseModalities: \[Modality\.AUDIO, Modality\.TEXT\]/,
`responseModalities: [Modality.AUDIO]`
);

fs.writeFileSync('server.ts', code);
