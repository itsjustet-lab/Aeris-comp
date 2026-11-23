const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    let msgCount = 0;
    const session = await ai.live.connect({ 
      model: "gemini-2.0-flash",
      config: {
        responseModalities: ["AUDIO"],
      },
      callbacks: {
        onmessage: (msg) => {
          msgCount++;
          if (msgCount < 5) console.log("Got msg:", JSON.stringify(msg).substring(0, 100));
        }
      }
    });
    console.log("Connected");
    
    session.sendClientContent({
      turns: [{ role: "user", parts: [{text: "Say hello!"}] }]
    });
    
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
