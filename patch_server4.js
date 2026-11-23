import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
/const server = app\.post\("[\s\S]+?res\.sendStatus\(200\);\n\}\);\napp\.listen/g,
`app.post("/api/log", express.json(), (req, res) => {
  require('fs').appendFileSync('client_error.log', JSON.stringify(req.body) + '\\n');
  res.sendStatus(200);
});
const server = app.listen`
);

fs.writeFileSync('server.ts', code);
