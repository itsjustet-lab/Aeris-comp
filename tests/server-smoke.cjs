const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {WebSocket}=require('ws');
test('production HTTP, missing credentials, export and live errors',async t=>{
 const server=spawn(process.execPath,['dist/server.cjs'],{env:{...process.env,NODE_ENV:'production',PORT:'3199',GEMINI_API_KEY:'',KINDROID_API_KEY:'',KINDROID_AI_ID:'',ELEVENLABS_API_KEY:''}});
 t.after(()=>server.kill());
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server startup timeout')),5000);server.stdout.on('data',d=>{if(d.toString().includes('Server running')){clearTimeout(timer);resolve()}});server.on('exit',c=>reject(Error('Server exited '+c)));server.stderr.on('data',d=>console.error(d.toString()))});
 const base='http://localhost:3199';
 assert.equal((await fetch(base+'/api/health')).status,200);
 assert.match(await (await fetch(base)).text(),/id="root"/);
 const chat=await fetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"message":"hello"}'});assert.equal(chat.status,503);
 const upload=await fetch(base+'/api/upload-media',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"key":"../escape","fileData":"YQ=="}'});assert.equal(upload.status,400);
 const status=await (await fetch(base+'/api/kindroid/status')).json();assert.equal(status.connected,false);
 const zip=await fetch(base+'/api/project/export');assert.match(zip.headers.get('content-type'),/application\/zip/);const bytes=Buffer.from(await zip.arrayBuffer());assert.equal(bytes.readUInt16LE(0),0x4b50);
 await new Promise((resolve,reject)=>{const ws=new WebSocket('ws://localhost:3199/live');ws.on('message',d=>{try{assert.match(JSON.parse(d).message,/GEMINI_API_KEY/);ws.close();resolve()}catch(e){reject(e)}});ws.on('error',reject)});
});
