import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
/app\.listen/g,
`app.post("/api/log", express.json(), (req, res) => {
  console.log("CLIENT ERROR:", req.body);
  res.sendStatus(200);
});
app.listen`
);

fs.writeFileSync('server.ts', code);
