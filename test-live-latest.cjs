const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const session = await ai.live.connect({ 
      model: "gemini-flash-latest"
    });
    console.log("Connected to latest!");
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
