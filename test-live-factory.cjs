const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const origCreate = ai.live.webSocketFactory.create.bind(ai.live.webSocketFactory);
    ai.live.webSocketFactory.create = function(url, headers, callbacks) {
      console.log("WS URL:", url);
      const ws = origCreate(url, headers, callbacks);
      const origSend = ws.send.bind(ws);
      ws.send = function(d) {
        console.log("WS SENDING:", d.toString());
        origSend(d);
      };
      const origOnclose = callbacks.onclose;
      callbacks.onclose = function(e) {
        console.log("WS CLOSED", e);
        if (origOnclose) origOnclose(e);
      };
      return ws;
    };
    
    console.log("Connecting...");
    const session = await ai.live.connect({ model: "gemini-3.1-flash-live-preview" });
    console.log("Connected!");
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
