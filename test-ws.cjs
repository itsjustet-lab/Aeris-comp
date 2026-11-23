const WebSocket = require('ws');
const ws = new WebSocket('ws://localhost:3000/live');
ws.on('open', () => {
  console.log('WS Connected, sending dummy audio...');
  ws.send(JSON.stringify({ audio: Buffer.alloc(1024).toString('base64') }));
});
ws.on('message', (data) => {
  console.log('Received:', data.toString().substring(0, 100));
});
ws.on('error', (err) => console.log('Error:', err));
ws.on('close', (code, reason) => console.log('Closed:', code, reason.toString()));
setTimeout(() => ws.close(), 5000);
