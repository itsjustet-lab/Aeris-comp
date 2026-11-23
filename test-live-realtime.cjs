const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const session = await ai.live.connect({ 
      model: "gemini-2.0-flash",
      config: {
        responseModalities: ["AUDIO"],
      },
      callbacks: {
        onmessage: (msg) => {
          console.log("Got msg");
        }
      }
    });
    console.log("Connected");
    await new Promise(r => setTimeout(r, 2000));
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
