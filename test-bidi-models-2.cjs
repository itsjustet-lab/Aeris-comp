const models = ["gemini-2.0-flash", "gemini-2.0-flash-lite-preview-02-05"];
const WebSocket = require('ws');
let i = 0;
function tryNext() {
  if (i >= models.length) return;
  const m = models[i++];
  const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${process.env.GEMINI_API_KEY}`);
  ws.on('open', () => {
    ws.send(JSON.stringify({ setup: { model: 'models/' + m }}));
  });
  ws.on('message', (d) => {
    console.log(m, "=> MSG:", d.toString().substring(0, 50));
    ws.close();
  });
  ws.on('close', (code, reason) => {
    if (code !== 1005) console.log(m, "=> Closed:", code, reason.toString());
    tryNext();
  });
  ws.on('error', (e) => {
    console.log(m, "=> Error:", e.message);
    tryNext();
  });
}
tryNext();
