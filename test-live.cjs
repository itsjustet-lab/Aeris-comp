console.log("Starting...");
const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
setTimeout(() => console.log("Timeout triggered!"), 2000);
async function run() {
  console.log("Calling connect...");
  try {
    const session = await ai.live.connect({ 
      model: "gemini-2.0-flash-exp",
    });
    console.log("Session:", session);
  } catch(e) {
    console.log("Caught:", e);
  }
}
run();
