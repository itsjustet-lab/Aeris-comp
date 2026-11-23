const WebSocket = require('ws');
const ws = new WebSocket('ws://localhost:3000/live');
ws.on('open', () => {
  console.log('WS Connected');
});
ws.on('error', (e) => console.error('WS Error:', e));
ws.on('close', () => console.log('WS Closed'));
