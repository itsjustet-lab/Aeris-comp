import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
`      clientWs.on("message", (data) => {
        try {
          const { audio, text } = JSON.parse(data.toString());
          if (audio) { 
             sendToSession({ audio: { data: audio, mimeType: "audio/pcm;rate=16000" } });
          }
          if (text) { 
             sendToSession({ text: text });
          }
        } catch (e) {
          require('fs').appendFileSync('/tmp/ws.log', 'WS ERR: ' + e.message + '\\n');
        }
      });`,
`      clientWs.on("message", (data) => {
        try {
          const { audio, text } = JSON.parse(data.toString());
          if (!session) return;
          if (audio) { 
             session.sendRealtimeInput([{ mimeType: "audio/pcm;rate=16000", data: audio }]);
          }
          if (text) { 
             session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });
          }
        } catch (e) {
          require('fs').appendFileSync('/tmp/ws.log', 'WS ERR: ' + e.message + '\\n');
        }
      });`
);

fs.writeFileSync('server.ts', code);
