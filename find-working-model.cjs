const models = [
  "gemini-2.0-flash-exp",
  "gemini-2.0-flash-001",
  "gemini-2.0-flash-lite-001",
  "gemini-3.1-flash-live-preview",
  "gemini-2.0-flash",
  "gemini-2.0-pro-exp-02-05",
  "gemini-flash-latest",
  "gemini-1.5-flash",
  "gemini-1.5-pro",
  "gemini-3.0-flash-live-preview",
  "models/gemini-2.0-flash-exp",
  "gemini-2.0-flash-lite-preview-02-05"
];
const WebSocket = require('ws');
async function testModel(m, api) {
  return new Promise(resolve => {
    const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${api}.GenerativeService.BidiGenerateContent?key=${process.env.GEMINI_API_KEY}`);
    ws.on('open', () => {
      ws.send(JSON.stringify({ setup: { model: 'models/' + m }}));
    });
    ws.on('message', (d) => {
      console.log(api, m, "=> MSG:", d.toString().substring(0, 50));
      ws.close();
      resolve(true);
    });
    ws.on('close', (code, reason) => {
      if (code !== 1005 && code !== 1000) console.log(api, m, "=> Closed:", code, reason.toString());
      resolve(false);
    });
    ws.on('error', (e) => {
      resolve(false);
    });
  });
}
async function run() {
  for (const api of ['v1alpha', 'v1beta']) {
    for (const m of models) {
      await testModel(m, api);
    }
  }
}
run();
