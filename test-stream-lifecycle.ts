import { GoogleGenAI, Modality } from '@google/genai';

async function testAudioStreamEnd() {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const session = await ai.live.connect({
    model: "gemini-3.1-flash-live-preview",
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: "You are a friendly assistant.",
    },
    callbacks: {
      onopen: () => console.log("Opened"),
      onerror: (err) => console.log("Error:", err),
      onclose: (e) => console.log("Closed:", e?.code, e?.reason),
      onmessage: (msg) => {
        if (msg.serverContent) {
          console.log("ServerContent:", JSON.stringify(msg.serverContent).slice(0, 100));
        }
      }
    }
  });

  await new Promise(r => setTimeout(r, 500));
  console.log("Turn 1: sending audio chunk...");
  const dummy = Buffer.alloc(16000 * 2).toString('base64');
  session.sendRealtimeInput({
    audio: { mimeType: "audio/pcm;rate=16000", data: dummy }
  });

  console.log("Sending audioStreamEnd...");
  session.sendRealtimeInput({
    audioStreamEnd: true
  } as any);

  await new Promise(r => setTimeout(r, 2000));

  console.log("Turn 2: sending audio chunk AFTER audioStreamEnd...");
  try {
    session.sendRealtimeInput({
      audio: { mimeType: "audio/pcm;rate=16000", data: dummy }
    });
    console.log("Turn 2 audio sent without error.");
  } catch (e: any) {
    console.error("Turn 2 error:", e?.message);
  }

  await new Promise(r => setTimeout(r, 2000));
  session.close();
}

testAudioStreamEnd().catch(console.error);
