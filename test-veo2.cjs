const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const interaction = await ai.interactions.create({
      model: 'models/veo-3.1-generate-preview',
      input: 'A hyper-realistic close-up of an elephant drinking a large cup of tea.',
      background: false,
      store: false,
      stream: false,
      response_format: { type: 'video', aspect_ratio: '16:9' }
    });
    console.log("Success:", interaction.output_video ? "got video" : "no video");
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
