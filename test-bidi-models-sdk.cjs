const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const session = await ai.live.connect({ 
      model: "gemini-3.1-flash-live-preview",
      config: {
        systemInstruction: { parts: [{text: "Hello"}]}
      }
    });
    console.log("Connected successfully to 3.1-flash-live-preview!");
    session.sendClientContent({ turns: [{ role: "user", parts: [{ text: "Are you there?" }] }], turnComplete: true });
  } catch (e) {
    console.error("SDK Connection Error:", e);
  }
}
run();
