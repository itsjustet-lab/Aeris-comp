const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  const models = ["gemini-3.1-flash-live", "gemini-3.0-flash-live"];
  for (const m of models) {
    console.log("Testing:", m);
    try {
      await new Promise((resolve) => {
        ai.live.connect({ 
          model: m,
          callbacks: {
            onopen: () => { console.log(m, "=> ON OPEN"); },
            onclose: (e) => { console.log(m, "=> ON CLOSE code:", e.code, "reason:", e.reason); resolve(); },
            onerror: (e) => { console.log(m, "=> ON ERROR"); resolve(); },
            onmessage: () => {}
          }
        }).catch(e => {
          console.log(m, "=> Catch Error", e.message);
          resolve();
        });
      });
    } catch (e) {}
  }
}
run();
