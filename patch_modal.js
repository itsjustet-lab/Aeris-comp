import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
  /responseModalities:\s*\[Modality\.AUDIO,\s*Modality\.TEXT\]/,
  `responseModalities: [Modality.AUDIO]`
);

fs.writeFileSync('server.ts', code);
