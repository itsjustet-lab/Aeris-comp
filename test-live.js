const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const session = await ai.live.connect({ 
      model: "gemini-2.0-flash",
      config: {
        responseModalities: ["AUDIO"],
      }
    });
    console.log("Connected successfully");
    process.exit(0);
  } catch(e) {
    console.log("Error object keys:", Object.keys(e));
    console.log("Error:", e);
    process.exit(1);
  }
}
run();
