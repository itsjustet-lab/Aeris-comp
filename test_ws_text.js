import WebSocket from 'ws';
const ws = new WebSocket('ws://127.0.0.1:3000/live?memory=test&persona=test&voice=Aoede&emotions={}');
ws.on('open', () => {
  console.log('Connected to WS');
  ws.send(JSON.stringify({ text: "Hello" }));
});
ws.on('message', (data) => {
  console.log('Received:', data.toString());
});
ws.on('close', (code, reason) => {
  console.log('WS Closed:', code, reason.toString());
});
ws.on('error', (err) => {
  console.error('WS Error:', err);
});
