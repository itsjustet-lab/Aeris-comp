import fs from 'fs';
let code = fs.readFileSync('index.html', 'utf8');

code = code.replace(/<script>\s*window\.addEventListener\('error'[\s\S]*?<\/script>/, '');
fs.writeFileSync('index.html', code);
