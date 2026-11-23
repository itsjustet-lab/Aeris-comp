const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function run() {
  try {
    const m = "gemini-2.0-flash";
    console.log("Trying", m);
    ai.live.webSocketFactory.create = function(url, headers, callbacks) {
      const NodeWebSocket = require('@google/genai/dist/node/index.cjs').NodeWebSocketFactory;
      const ws = new (require('ws'))(url, { headers });
      ws.on('open', () => callbacks.onopen());
      ws.on('message', (d) => {
        console.log("WS MSG:", d.toString());
        callbacks.onmessage({ data: d.toString() });
      });
      ws.on('close', () => console.log("WS Closed"));
      ws.on('error', (e) => console.log("WS Error:", e));
      return {
        connect: () => {},
        send: (d) => { console.log("WS SEND:", d); ws.send(d); }
      };
    };
    
    await ai.live.connect({ model: m });
  } catch(e) {
    console.log("Error:", e);
  }
}
run();
