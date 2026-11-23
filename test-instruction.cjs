const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  const session = await ai.live.connect({ 
    model: "gemini-3.1-flash-live-preview",
    config: {
      systemInstruction: { parts: [{text: "Include [sigh] in your response, but DO NOT say 'bracket sigh' out loud in the audio. Be silent or actually sigh."}]}
    }
  });
  console.log("Connected");
  session.sendClientContent({ turns: [{ role: "user", parts: [{ text: "Say hello and sigh." }] }], turnComplete: true });
}
run();
