const { GoogleGenAI, Modality } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    console.log("Connecting...");
    const session = await ai.live.connect({
      model: "gemini-3.1-flash-live-preview",
      config: {
        responseModalities: ["AUDIO"],
      },
      callbacks: {
        onmessage: (msg) => {
          console.log("Got message:", JSON.stringify(msg).substring(0, 200));
        }
      }
    });
    console.log("Connected!");
    setTimeout(() => { console.log("Closing..."); session.close(); }, 5000);
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
