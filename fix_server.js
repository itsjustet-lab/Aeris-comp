const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf8');
code = code.replace("\\\\nconst app = express();", "\\nconst app = express();");
fs.writeFileSync('server.ts', code);
