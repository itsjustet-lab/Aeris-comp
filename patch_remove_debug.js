import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

const debugRegex = /\{\/\* Live Transcript Debug Overlay \*\/\}[\s\S]*?\{\/\* Live Transcript \*\/\}/g;
code = code.replace(debugRegex, '');

// fallback just in case
code = code.replace(/\{\/\* Live Transcript Debug Overlay \*\/\}[\s\S]*?<\/div>\s*<\/div>\s*\)\}/g, '');
// remove the other live transcript
code = code.replace(/\{uiVisible && transcripts\.length > 0 && \([\s\S]*?<\/div>\s*<\/div>\s*\)\}/, '');

fs.writeFileSync('src/App.tsx', code);
