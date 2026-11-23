import { GoogleGenAI, Modality } from '@google/genai';

async function main() {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const session = await ai.live.connect({
    model: "gemini-3.1-flash-live-preview",
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: "You are Maya. Respond to speech.",
      outputAudioTranscription: {},
      inputAudioTranscription: {},
    },
    callbacks: {
      onopen: () => console.log("Opened"),
      onerror: (err) => console.log("Error:", err),
      onclose: (e) => console.log("Closed:", e?.code, e?.reason),
      onmessage: (msg) => {
        console.log("Message:", JSON.stringify(msg).slice(0, 200));
      }
    }
  });

  await new Promise(r => setTimeout(r, 500));
  console.log("Sending audioStreamEnd...");
  try {
    session.sendRealtimeInput({
      audioStreamEnd: true
    } as any);
    console.log("Sent audioStreamEnd successfully!");
  } catch (e: any) {
    console.error("audioStreamEnd error:", e);
  }

  await new Promise(r => setTimeout(r, 2000));
  session.close();
}

main().catch(console.error);
