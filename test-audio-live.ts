import { GoogleGenAI, Modality } from '@google/genai';

async function main() {
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  console.log("Connecting directly to ai.live.connect...");
  const session = await ai.live.connect({
    model: "gemini-3.1-flash-live-preview",
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } },
      },
      systemInstruction: "You are Maya. Whenever you hear speech or sound, respond immediately with warm friendly words.",
      outputAudioTranscription: {},
      inputAudioTranscription: {},
    },
    callbacks: {
      onopen: () => console.log("[CALLBACK onopen] Session opened!"),
      onclose: (e) => console.log("[CALLBACK onclose]", e?.code, e?.reason),
      onerror: (err) => console.log("[CALLBACK onerror]", err),
      onmessage: (msg) => {
        if (msg.serverContent) {
          const text = (msg.serverContent as any)?.modelTurn?.parts?.[0]?.text || (msg.serverContent as any)?.outputTranscription?.text;
          const userTranscription = (msg.serverContent as any)?.inputTranscription?.text;
          const hasAudio = Boolean((msg.serverContent as any)?.modelTurn?.parts?.[0]?.inlineData?.data);
          console.log("[SERVER CONTENT]", { text, userTranscription, hasAudio, turnComplete: msg.serverContent.turnComplete });
        }
      }
    }
  });

  // Wait for session to be ready
  await new Promise(r => setTimeout(r, 1000));

  // Generate 2 seconds of 16kHz PCM audio
  const sampleRate = 16000;
  const duration = 2.0;
  const totalSamples = Math.floor(sampleRate * duration);
  const buffer = Buffer.alloc(totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    // 300Hz tone with modulation
    const s = Math.sin(2 * Math.PI * 300 * (i / sampleRate)) * 12000;
    buffer.writeInt16LE(Math.floor(s), i * 2);
  }

  console.log("Sending real audio chunks via sendRealtimeInput({ audio: { data, mimeType } })...");
  const chunkSize = 4096 * 2; // 8192 bytes = 4096 samples = 256ms
  for (let offset = 0; offset < buffer.length; offset += chunkSize) {
    const chunk = buffer.subarray(offset, offset + chunkSize);
    const base64 = chunk.toString('base64');
    try {
      session.sendRealtimeInput({
        audio: {
          mimeType: "audio/pcm;rate=16000",
          data: base64
        }
      });
      console.log(`Sent chunk ${offset / chunkSize + 1}`);
    } catch (e: any) {
      console.error("sendRealtimeInput error:", e?.message);
    }
    await new Promise(r => setTimeout(r, 200));
  }

  console.log("Done sending audio chunks. Waiting 8 seconds for model response...");
  await new Promise(r => setTimeout(r, 8000));
  console.log("Closing session...");
  session.close();
}

main().catch(console.error);
