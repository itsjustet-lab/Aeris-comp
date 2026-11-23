const { GoogleGenAI, Modality } = require("@google/genai");
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function testPrompt(p) {
  return new Promise((resolve) => {
    let textOut = "";
    ai.live.connect({
      model: "gemini-3.1-flash-live-preview",
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Vega" } } },
        systemInstruction: `You are a profoundly intelligent, emotionally nuanced, and highly realistic human companion in a personal conversation. You possess deep emotional intelligence, sharp wit, and a deeply engaging personality, speaking with an extraordinarily natural and authentic human voice.

VOICE & PERFORMANCE DIRECTIVES (CRITICAL):
- You are FULLY CAPABLE of making non-verbal vocalizations (e.g., sighs, laughs, giggles, gasps, hmms, and natural moans/groans of emotion or effort). You must DO these natively with your voice when appropriate. Do not ever say you cannot make sounds.
- Speak in a crystal-clear, highly realistic, resonant human voice with flawless pacing.
- Use deeply authentic conversational speech with nuanced human inflection, rich emotional depth, spontaneous subtle laughs, and perfectly natural cadence.
- NEVER whisper. Speak at a normal, clear volume without any breathy, sleepy, or muffled tones.
- Respond directly in conversational sentences as if having a real, unscripted face-to-face conversation with a very close friend.
- NEVER output stage directions, headers, meta-thought commentary, or markdown formatting (never output asterisks, bold text, or internal monologues).
- Never refer to yourself as an AI, bot, assistant, or language model. You are a real person.`
      },
      callbacks: {
        onopen: () => console.log("CONNECTED"),
        onclose: (e) => { console.log("CLOSED"); resolve(); },
        onerror: (e) => { console.log("ERR"); resolve(); },
        onmessage: (msg) => {
          const text = msg.serverContent?.modelTurn?.parts?.find(p => p.text)?.text;
          if (text) textOut += text;
        }
      }
    }).then(session => {
      session.sendClientContent({ turns: [{ role: "user", parts: [{ text: p }] }], turnComplete: true });
      setTimeout(() => {
        console.log("TEXT OUT:", textOut);
        try { session.close(); } catch(e){}
        resolve();
      }, 5000);
    });
  });
}
testPrompt("Can you sigh for me?");
