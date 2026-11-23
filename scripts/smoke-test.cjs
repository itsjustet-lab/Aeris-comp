const http = require('http');
const WebSocket = require('ws');

async function runAudit() {
  console.log('====================================================');
  console.log('         OMNI PERSONA COMPANION - FULL AUDIT        ');
  console.log('====================================================');

  const results = {
    httpRoot: false,
    projectZip: false,
    apiExport: false,
    ttsEndpoint: false,
    sttEndpoint: false,
    wsLiveHandshake: false,
    geminiLiveAudioStream: false,
    audioChunksReceived: 0,
    audioBytesReceived: 0
  };

  // 1. HTTP Root Check
  console.log('\n[1/7] Testing HTTP root route (GET /)...');
  await new Promise((resolve, reject) => {
    http.get('http://localhost:3000/', (res) => {
      console.log(`  -> Status: ${res.statusCode} (Content-Type: ${res.headers['content-type']})`);
      if (res.statusCode === 200) results.httpRoot = true;
      resolve();
    }).on('error', (err) => {
      console.error('  -> HTTP Root failed:', err.message);
      resolve();
    });
  });

  // 2. Project ZIP Endpoint Check
  console.log('\n[2/7] Testing direct ZIP download (GET /project.zip)...');
  await new Promise((resolve) => {
    http.get('http://localhost:3000/project.zip', (res) => {
      console.log(`  -> Status: ${res.statusCode} (Length: ${res.headers['content-length']} bytes)`);
      if (res.statusCode === 200 && Number(res.headers['content-length']) > 100000) {
        results.projectZip = true;
      }
      resolve();
    }).on('error', (err) => {
      console.error('  -> /project.zip failed:', err.message);
      resolve();
    });
  });

  // 3. API Export Endpoint Check
  console.log('\n[3/7] Testing API ZIP export (GET /api/project/export)...');
  await new Promise((resolve) => {
    http.get('http://localhost:3000/api/project/export', (res) => {
      console.log(`  -> Status: ${res.statusCode} (Type: ${res.headers['content-type']}, Length: ${res.headers['content-length']} bytes)`);
      if (res.statusCode === 200 && Number(res.headers['content-length']) > 100000) {
        results.apiExport = true;
      }
      resolve();
    }).on('error', (err) => {
      console.error('  -> /api/project/export failed:', err.message);
      resolve();
    });
  });

  // 4. TTS Endpoint Check
  console.log('\n[4/7] Testing TTS endpoint (POST /api/tts)...');
  await new Promise((resolve) => {
    const postData = JSON.stringify({ text: "Smoke test audio check.", voice: "Sulafat" });
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: '/api/tts',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          if (res.statusCode === 200 && data.audio) {
            console.log(`  -> TTS Success: Received audio payload (${data.audio.length} chars base64, source: ${data.source || 'gemini'})`);
            results.ttsEndpoint = true;
          } else {
            console.log(`  -> TTS Status ${res.statusCode}:`, data);
          }
        } catch (e) {
          console.log(`  -> TTS Response parsing error:`, body.slice(0, 100));
        }
        resolve();
      });
    });
    req.on('error', (err) => {
      console.error('  -> TTS request failed:', err.message);
      resolve();
    });
    req.write(postData);
    req.end();
  });

  // 5. STT Endpoint Check
  console.log('\n[5/7] Testing STT endpoint (POST /api/stt)...');
  await new Promise((resolve) => {
    // Generate simple 1-sec 16kHz WAV
    const totalPcmBytes = 32000;
    const wavHeader = Buffer.alloc(44);
    wavHeader.write('RIFF', 0);
    wavHeader.writeUInt32LE(36 + totalPcmBytes, 4);
    wavHeader.write('WAVE', 8);
    wavHeader.write('fmt ', 12);
    wavHeader.writeUInt32LE(16, 16);
    wavHeader.writeUInt16LE(1, 20);
    wavHeader.writeUInt16LE(1, 22);
    wavHeader.writeUInt32LE(16000, 24);
    wavHeader.writeUInt32LE(32000, 28);
    wavHeader.writeUInt16LE(2, 32);
    wavHeader.writeUInt16LE(16, 34);
    wavHeader.write('data', 36);
    wavHeader.writeUInt32LE(totalPcmBytes, 40);
    const silence = Buffer.alloc(totalPcmBytes, 0);
    const wavBase64 = Buffer.concat([wavHeader, silence]).toString('base64');

    const postData = JSON.stringify({ audioBase64: wavBase64, mimeType: 'audio/wav' });
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: '/api/stt',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          if (res.statusCode === 200 && 'transcript' in data) {
            console.log(`  -> STT Success: Handled audio submission (transcript: "${data.transcript}")`);
            results.sttEndpoint = true;
          } else {
            console.log(`  -> STT Status ${res.statusCode}:`, data);
          }
        } catch (e) {
          console.log(`  -> STT Response parsing error:`, body.slice(0, 100));
        }
        resolve();
      });
    });
    req.on('error', (err) => {
      console.error('  -> STT request failed:', err.message);
      resolve();
    });
    req.write(postData);
    req.end();
  });

  // 6 & 7. WebSocket /live Handshake & Gemini Live Turn Test
  console.log('\n[6/7 & 7/7] Testing WebSocket /live handshake and Gemini 3.1 Live audio stream...');
  await new Promise((resolve) => {
    let ws;
    try {
      ws = new WebSocket('ws://localhost:3000/live');
    } catch (e) {
      console.error('  -> WebSocket constructor failed:', e.message);
      return resolve();
    }

    const timeout = setTimeout(() => {
      console.warn('  -> Live turn timed out after 10 seconds.');
      if (ws.readyState === WebSocket.OPEN) ws.close();
      resolve();
    }, 10000);

    ws.on('open', () => {
      console.log('  -> WS Connected. Sending init payload (Voice: Sulafat)...');
      ws.send(JSON.stringify({
        type: 'init',
        voice: 'Sulafat',
        persona: 'You are Aeris, Cosmo\'s warm and lively companion.',
        accent: 'latina'
      }));
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'ready') {
          console.log('  -> [6/7 PASS] Received ready confirmation from Gemini Live session.');
          results.wsLiveHandshake = true;
          console.log('  -> Dispatching live speech turn: "Say hello in three words"...');
          ws.send(JSON.stringify({ userText: 'Say hello in three words' }));
        }

        if (msg.audio) {
          results.geminiLiveAudioStream = true;
          results.audioChunksReceived++;
          results.audioBytesReceived += Buffer.from(msg.audio, 'base64').length;
        }

        if (msg.turnComplete && results.audioChunksReceived > 0) {
          console.log(`  -> [7/7 PASS] Model Turn Complete!`);
          console.log(`     Total audio chunks: ${results.audioChunksReceived}`);
          console.log(`     Total audio bytes: ${results.audioBytesReceived} bytes`);
          clearTimeout(timeout);
          ws.close();
          resolve();
        }
      } catch (err) {
        console.error('  -> Error parsing WS message:', err);
      }
    });

    ws.on('error', (err) => {
      console.error('  -> WS error:', err.message);
      clearTimeout(timeout);
      resolve();
    });
  });

  console.log('\n====================================================');
  console.log('                 AUDIT SUMMARY                      ');
  console.log('====================================================');
  console.log(`1. HTTP Root (200 OK):                ${results.httpRoot ? 'PASSED' : 'FAILED'}`);
  console.log(`2. Static Project ZIP (200 OK):       ${results.projectZip ? 'PASSED' : 'FAILED'}`);
  console.log(`3. API Project Export (200 OK):       ${results.apiExport ? 'PASSED' : 'FAILED'}`);
  console.log(`4. Neural TTS Endpoint:               ${results.ttsEndpoint ? 'PASSED' : 'FAILED'}`);
  console.log(`5. Speech-to-Text Endpoint:           ${results.sttEndpoint ? 'PASSED' : 'FAILED'}`);
  console.log(`6. Live WebSocket Handshake:          ${results.wsLiveHandshake ? 'PASSED' : 'FAILED'}`);
  console.log(`7. Gemini 3.1 Live Audio Streaming:   ${results.geminiLiveAudioStream ? 'PASSED' : 'FAILED'}`);
  console.log(`   -> Total Audio Chunks Received:    ${results.audioChunksReceived}`);
  console.log(`   -> Total Audio Bytes Received:     ${results.audioBytesReceived}`);
  console.log('====================================================');

  const allPassed = results.httpRoot && results.projectZip && results.apiExport &&
                    results.ttsEndpoint && results.sttEndpoint && results.wsLiveHandshake &&
                    results.geminiLiveAudioStream;

  if (allPassed) {
    console.log('AUDIT RESULT: 100% OPERATIONAL - ALL SMOKE TESTS PASSED');
    process.exit(0);
  } else {
    console.error('AUDIT RESULT: SOME CHECKS FAILED');
    process.exit(1);
  }
}

runAudit();
