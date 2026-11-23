import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
`        callbacks: {
          onmessage: (message: LiveServerMessage) => {`,
`        callbacks: {
          onopen: () => require('fs').appendFileSync('/tmp/ws_in.log', 'LIVE OPEN\\n'),
          onclose: (e) => require('fs').appendFileSync('/tmp/ws_in.log', 'LIVE CLOSE ' + JSON.stringify(e) + '\\n'),
          onerror: (e) => require('fs').appendFileSync('/tmp/ws_in.log', 'LIVE ERR ' + JSON.stringify(e) + '\\n'),
          onmessage: (message: LiveServerMessage) => {`
);

fs.writeFileSync('server.ts', code);
