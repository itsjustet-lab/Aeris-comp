const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {WebSocket}=require('ws');
test('call bridge forwards typed and audio turns, emits replies and reports stalled turns',async t=>{
 const child=spawn(process.execPath,['--require','./tests/mock-provider.cjs','dist/server.cjs'],{env:{...process.env,NODE_ENV:'production',PORT:'3201',GEMINI_API_KEY:'simulated-key',LIVE_RESPONSE_TIMEOUT_MS:'100'}});
 t.after(()=>child.kill());
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('startup timeout')),5000);child.stdout.on('data',d=>{if(d.toString().includes('Server running')){clearTimeout(timeout);resolve()}});child.on('exit',c=>reject(Error('server exited '+c)));child.stderr.on('data',d=>process.stderr.write(d))});
 const ws=new WebSocket('ws://localhost:3201/live');t.after(()=>ws.close());
 const received=[];ws.on('message',d=>received.push(JSON.parse(d)));
 await new Promise((resolve,reject)=>{ws.on('open',resolve);ws.on('error',reject)});
 const wait=async pred=>{const start=Date.now();while(!pred()){if(Date.now()-start>2500)throw Error('message timeout '+JSON.stringify(received));await new Promise(r=>setTimeout(r,10))}};
 ws.send(JSON.stringify({type:'init'}));await wait(()=>received.some(m=>m.type==='ready'));
 ws.send(JSON.stringify({text:'hello'}));await wait(()=>received.some(m=>m.audio));assert.ok(received.some(m=>m.type==='transcript'&&m.role==='model'));
 received.length=0;ws.send(JSON.stringify({audio:'AAAA'}));ws.send(JSON.stringify({type:'turnComplete'}));await wait(()=>received.some(m=>m.audio));
 received.length=0;ws.send(JSON.stringify({text:'stall'}));await wait(()=>received.some(m=>m.type==='error'));assert.match(received.find(m=>m.type==='error').message,/no response/);
});
