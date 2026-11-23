import { GoogleGenAI, Modality } from '@google/genai';
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

async function main() {
  const session = await ai.live.connect({
        model: "gemini-3.1-flash-live-preview",
        config: {
          responseModalities: [Modality.AUDIO],
        },
  });
  console.log("Connected");
  session.sendClientContent({ turns: [{ role: "user", parts: [{ text: "Hello" }] }], turnComplete: true });
  console.log("Sent");
  setTimeout(() => process.exit(0), 5000);
}
main().catch(console.error);
