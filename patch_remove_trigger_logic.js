import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

const regex = /  \/\/ Check transcripts against triggers[\s\S]*?\}, \[transcripts, triggers, isConnected\]\);/;
code = code.replace(regex, '');

fs.writeFileSync('src/App.tsx', code);
