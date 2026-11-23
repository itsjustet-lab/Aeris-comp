const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  const m = "gemini-3.1-flash-live-preview";
  console.log("Testing 3.1 send full");
  try {
    const session = await ai.live.connect({ 
      model: m,
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } },
        },
        systemInstruction: { parts: [{text: "Hello"}]},
        outputAudioTranscription: {},
        inputAudioTranscription: {},
      },
      callbacks: {
        onopen: () => { 
          console.log("ON OPEN"); 
        },
        onclose: (e) => { console.log("ON CLOSE code:", e.code, "reason:", e.reason); process.exit(0); },
        onerror: (e) => { console.log("ON ERROR", e); process.exit(0); },
        onmessage: (m) => { console.log("ON MESSAGE"); process.exit(0); }
      }
    });
    session.sendClientContent({ turns: [{ role: "user", parts: [{ text: "Hello?" }] }], turnComplete: true });
  } catch (e) {}
}
run();
