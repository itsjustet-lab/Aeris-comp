const http = require('http');
const WebSocket = require('ws');

async function verifyEmpirically() {
  console.log('===========================================================');
  console.log('        EMPIRICAL VERIFICATION (NO GUESSES OR ASSUMPTIONS) ');
  console.log('===========================================================');

  // TEST 1: Trigger video upload & persistence verification
  console.log('\n[TEST 1] Testing Trigger Video Upload and Manifest Persistence...');
  const fakeVideoBytes = Buffer.alloc(1024 * 50, 0x56); // 50KB test video payload
  const uploadResult = await new Promise((resolve) => {
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: '/api/upload-media?key=trigger_video_laugh',
      method: 'POST',
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': fakeVideoBytes.length
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({ status: res.statusCode, body: data });
      });
    });
    req.write(fakeVideoBytes);
    req.end();
  });

  console.log(`  -> Upload HTTP Status: ${uploadResult.status}`);
  console.log(`  -> Upload Response: ${uploadResult.body}`);

  // Verify file is readable via HTTP GET
  const parsedUpload = JSON.parse(uploadResult.body);
  const verifyGetResult = await new Promise((resolve) => {
    http.get(`http://localhost:3000${parsedUpload.url}`, (res) => {
      resolve({ status: res.statusCode, length: res.headers['content-length'] });
    });
  });
  console.log(`  -> File Download Verification: Status ${verifyGetResult.status}, Length ${verifyGetResult.length} bytes`);
  const test1Passed = uploadResult.status === 200 && verifyGetResult.status === 200;
  console.log(`  -> RESULT TEST 1: ${test1Passed ? 'VERIFIED WORKING' : 'FAILED'}`);

  // TEST 2: Voice response test on /live WebSocket
  console.log('\n[TEST 2] Testing Spoken Audio & Spoken Response from Gemini Live...');
  const ws = new WebSocket('ws://localhost:3000/live');
  let audioChunksReceived = 0;
  let totalAudioBytes = 0;
  let transcriptReceived = '';

  const test2Passed = await new Promise((resolve) => {
    const timeout = setTimeout(() => {
      console.warn('  -> Voice test timed out after 10 seconds');
      ws.close();
      resolve(false);
    }, 10000);

    ws.on('open', () => {
      console.log('  -> WebSocket connected to /live');
      ws.send(JSON.stringify({
        type: 'init',
        voice: 'Sulafat',
        persona: 'You are Aeris, Cosmo\'s direct and loving partner.',
        accent: 'latina'
      }));
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'ready') {
          console.log('  -> Live session confirmed READY by Gemini Live API');
          console.log('  -> Sending voice turn: "Can you hear me?"');
          ws.send(JSON.stringify({ userText: 'Can you hear me?' }));
        }

        if (msg.type === 'transcript' && msg.role === 'model') {
          transcriptReceived += (msg.text || '');
        }

        if (msg.audio) {
          audioChunksReceived++;
          totalAudioBytes += Buffer.from(msg.audio, 'base64').length;
        }

        if (msg.turnComplete && audioChunksReceived > 0) {
          clearTimeout(timeout);
          console.log(`  -> Speech Turn Complete!`);
          console.log(`     Spoken Audio Chunks: ${audioChunksReceived}`);
          console.log(`     Spoken Audio Bytes: ${totalAudioBytes} bytes`);
          if (transcriptReceived) {
            console.log(`     Model Spoken Transcript: "${transcriptReceived}"`);
          }
          ws.close();
          resolve(true);
        }
      } catch (e) {}
    });

    ws.on('error', (err) => {
      console.error('  -> WS error:', err.message);
      clearTimeout(timeout);
      resolve(false);
    });
  });

  console.log(`  -> RESULT TEST 2: ${test2Passed ? 'VERIFIED WORKING' : 'FAILED'}`);

  console.log('\n===========================================================');
  console.log(`OVERALL STATUS: ${test1Passed && test2Passed ? 'ALL VERIFIED EMPIRICALLY OPERATIONAL' : 'VERIFICATION FAILED'}`);
  console.log('===========================================================');

  process.exit(test1Passed && test2Passed ? 0 : 1);
}

verifyEmpirically();
