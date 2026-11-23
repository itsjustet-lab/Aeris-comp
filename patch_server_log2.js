import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

if (!code.includes("import fs from 'fs'")) {
  code = "import fs from 'fs';\n" + code;
}

code = code.replace(/import \{ appendFileSync \} from 'fs';/, '');
code = code.replace(/appendFileSync\(/, 'fs.appendFileSync(');

fs.writeFileSync('server.ts', code);
