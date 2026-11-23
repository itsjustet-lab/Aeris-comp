const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const models = ["gemini-2.5-flash-native-audio-latest", "gemini-3.1-flash-live-preview", "gemini-3.8-live"];
    for (const m of models) {
      console.log("Trying", m);
      const ws = new (require('ws'))(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${process.env.GEMINI_API_KEY}`);
      ws.on('open', () => {
        console.log(m, 'WS OPEN');
        ws.send(JSON.stringify({ setup: { model: 'models/' + m }}));
      });
      ws.on('message', (d) => {
        console.log(m, "WS MSG:", d.toString());
      });
      ws.on('close', (code, reason) => console.log(m, "WS Closed:", code, reason.toString()));
      ws.on('error', (e) => console.log(m, "WS Error:", e));
    }
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
