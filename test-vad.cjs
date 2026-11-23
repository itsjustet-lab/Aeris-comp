const { GoogleGenAI, Modality } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function testNativeVAD() {
  console.log("Generating sample user speech via TTS...");
  const ttsResponse = await ai.models.generateContent({
    model: 'gemini-3.8-flash',
    contents: [{ role: 'user', parts: [{ text: 'Give a 3-word phrase.' }] }]
  });
  console.log("TTS Prompt text:", ttsResponse.text);

  // Connect Gemini Live session
  let liveAudioResponses = 0;
  const sess = await ai.live.connect({
    model: 'gemini-3.1-flash-live-preview',
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Sulafat' } } }
    },
    callbacks: {
      onopen: () => console.log("Live session connected"),
      onmessage: (m) => {
        if (m.serverContent?.modelTurn?.parts) {
          for (const p of m.serverContent.modelTurn.parts) {
            if (p.inlineData?.data) liveAudioResponses++;
          }
        }
        if (m.serverContent?.turnComplete) {
          console.log("Native VAD turn complete! Audio chunks:", liveAudioResponses);
        }
      }
    }
  });

  // Test sending text turn
  sess.sendClientContent({
    turns: [{ role: 'user', parts: [{ text: 'Hello Aeris, are you listening to me?' }] }],
    turnComplete: true
  });

  await new Promise(r => setTimeout(r, 4000));
  console.log("Total audio chunks received:", liveAudioResponses);
  sess.close();
  process.exit(liveAudioResponses > 0 ? 0 : 1);
}

testNativeVAD();
