const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const session = await ai.live.connect({ 
      model: "gemini-3.1-flash-live-preview"
    });
    console.log("Connected to live preview!");
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
