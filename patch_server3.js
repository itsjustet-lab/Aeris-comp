import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');
code = code.replace(/import fs from 'fs';\n/, '');
code = code.replace(/fs\.appendFileSync\('client_error\.log', JSON\.stringify\(req\.body\) \+ '\\\\n'\);/, "require('fs').appendFileSync('client_error.log', JSON.stringify(req.body) + '\\n');");
fs.writeFileSync('server.ts', code);
