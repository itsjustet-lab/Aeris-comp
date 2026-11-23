const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  const models = ["gemini-2.0-flash-exp", "gemini-2.0-flash", "gemini-2.0-flash-lite-preview-02-05"];
  for (const m of models) {
    try {
      console.log("Testing:", m);
      const session = await ai.live.connect({ 
        model: m,
        callbacks: {
          onopen: () => console.log(m, "=> ON OPEN"),
          onclose: (e) => console.log(m, "=> ON CLOSE code:", e.code, "reason:", e.reason),
          onerror: (e) => console.log(m, "=> ON ERROR", e.message),
        }
      });
      await new Promise(r => setTimeout(r, 2000));
    } catch (e) {
      console.error(m, "=> Catch Error");
    }
  }
}
run();
