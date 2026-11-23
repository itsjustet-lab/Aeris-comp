const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const session = await ai.live.connect({ 
      model: "gemini-3.1-flash-live-preview",
      config: {
        systemInstruction: { parts: [{text: "Hello"}]}
      },
      callbacks: {
        onopen: () => console.log("ON OPEN"),
        onclose: (e) => console.log("ON CLOSE", e),
        onerror: (e) => console.log("ON ERROR", e),
        onmessage: (m) => console.log("ON MESSAGE", JSON.stringify(m).substring(0, 50))
      }
    });
    console.log("Connect call completed!");
  } catch (e) {
    console.error("SDK Connection Error:", e);
  }
}
run();
