import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
/setActiveVideoSrc\(t\.videoDataUrl\);/g,
`setActiveVideoSrc(prev => prev === t.videoDataUrl ? null : t.videoDataUrl);`
);

fs.writeFileSync('src/App.tsx', code);
