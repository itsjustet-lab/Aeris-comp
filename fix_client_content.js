import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
  /sessionPromise\.then\(session => session\.sendClientContent\(\{ turns: \[\{ role: "user", parts: \[\{ text: text \}\] \}\], turnComplete: true \}\)\)/g,
  `sessionPromise.then(session => session.send({ clientContent: { turns: [{ role: "user", parts: [{ text: text }] }], turnComplete: true } }))`
);

fs.writeFileSync('server.ts', code);
