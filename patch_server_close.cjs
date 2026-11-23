const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf8');

const targetOnClose = `          onclose: (e) => {
            console.log("Gemini Live Session Closed:", e);
            fs.appendFileSync('/tmp/ws_in.log', 'LIVE CLOSE ' + JSON.stringify(e) + '\\n');
          },
          onerror: (e: any) => {
            const errDetails = e?.message || e?.error?.message || e?.error || e?.type || e?.toString();
            console.log("Gemini Live Session Error:", errDetails);
            fs.appendFileSync('/tmp/ws_in.log', 'LIVE ERR ' + errDetails + '\\n');
          },`;

const replacementOnClose = `          onclose: (e) => {
            console.log("Gemini Live Session Closed:", e);
            fs.appendFileSync('/tmp/ws_in.log', 'LIVE CLOSE ' + JSON.stringify(e) + '\\n');
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
          onerror: (e: any) => {
            const errDetails = e?.message || e?.error?.message || e?.error || e?.type || e?.toString();
            console.log("Gemini Live Session Error:", errDetails);
            fs.appendFileSync('/tmp/ws_in.log', 'LIVE ERR ' + errDetails + '\\n');
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'error', message: 'Gemini API Session Error: ' + errDetails }));
              clientWs.close();
            }
          },`;

if (code.includes(targetOnClose)) {
  code = code.replace(targetOnClose, replacementOnClose);
  fs.writeFileSync('server.ts', code);
  console.log("Successfully patched server.ts onClose and onError.");
} else {
  console.log("Failed to find target in server.ts");
}
