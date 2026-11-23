import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
`        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;`,
`        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            require('fs').appendFileSync('/tmp/ws_in.log', JSON.stringify(message) + '\\n');
            const audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;`
);

fs.writeFileSync('server.ts', code);
