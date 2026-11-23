import WebSocket from 'ws';

const ws = new WebSocket('ws://localhost:3000/live');
ws.on('open', () => {
  console.log('WS OPEN, waiting 2s...');
  setTimeout(() => {
    console.log('SENDING AUDIO (empty pcm)');
    // Send 1 second of silence
    const silence = Buffer.alloc(32000, 0).toString('base64');
    ws.send(JSON.stringify({ audio: silence }));
  }, 2000);
});
ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.type === 'transcript') {
    console.log('RECEIVED TRANSCRIPT:', msg.text);
  } else if (msg.audio) {
    console.log('RECEIVED AUDIO chunk');
  }
});
ws.on('error', (e) => console.error(e));
setTimeout(() => ws.close(), 7000);
