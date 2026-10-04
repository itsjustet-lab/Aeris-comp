const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {transformSync}=require('esbuild');
const fs=require('node:fs');
function harness() {
  const states=[];const sockets=[];let resolveMic;let tracksStopped=0;let wired=0;let processor;
  const stream={getTracks:()=>[{stop(){tracksStopped++}}],getAudioTracks:()=>[]};
  class WS {static OPEN=1;constructor(){this.readyState=0;sockets.push(this)}send(data){(this.sent ||= []).push(JSON.parse(data))}close(){this.readyState=3;this.onclose?.()} }
  class AC {constructor(){this.state='running';this.sampleRate=48000;this.destination={};}createBuffer(){return {}}createBufferSource(){return {connect(){},start(){}}}createMediaStreamSource(){wired++;return {connect(){}}}createAnalyser(){return {frequencyBinCount:128,getByteFrequencyData(){}}}createScriptProcessor(){processor={connect(){},disconnect(){}};return processor}createGain(){return {gain:{},connect(){}}}close(){this.state='closed';return Promise.resolve()} }
  const react={useState(v){const idx=states.length;states.push(v);return [v,x=>states[idx]=typeof x==='function'?x(states[idx]):x]},useRef:v=>({current:v}),useEffect(){},useCallback:f=>f};
  const mod={exports:{}};
  const sandbox={module:mod,exports:mod.exports,require(name){if(name==='react')return react;if(name.includes('audioUtils'))return {StreamingPCMPlayer:class{getAnalyser(){return null}getIsPlaying(){return false}close(){}stop(){}},pcmToBase64(){return 'AAAA'}};return {VoiceEmotionAnalyzer:class{attachAnalyser(){}},FacialAnimationRig:class{}}},window:{AudioContext:AC,location:{protocol:'http:',host:'localhost'}},navigator:{mediaDevices:{getUserMedia:()=>new Promise(r=>resolveMic=r)}},WebSocket:WS,console,setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},requestAnimationFrame:()=>1,cancelAnimationFrame(){},Float32Array,Uint8Array};
  vm.runInNewContext(transformSync(fs.readFileSync('src/hooks/useLiveVoice.ts','utf8'),{loader:'ts',format:'cjs'}).code,sandbox);
  const hook=mod.exports.useLiveVoice('','','Sulafat');
  return {hook,states,sockets,stream,resolve:()=>resolveMic(stream),wired:()=>wired,stopped:()=>tracksStopped,processor:()=>processor};
}
test('early microphone waits for Gemini readiness',async()=>{const h=harness();await h.hook.connect();h.resolve();await Promise.resolve();assert.equal(h.wired(),0);const ws=h.sockets[0];ws.readyState=1;ws.onopen();assert.equal(h.states[0],false);assert.equal(h.states[1],true);ws.onmessage({data:JSON.stringify({type:'ready'})});assert.equal(h.wired(),1);assert.equal(h.states[0],true);h.hook.disconnect();assert.equal(h.stopped(),1)});
test('late microphone is stopped after cancellation',async()=>{const h=harness();await h.hook.connect();h.hook.disconnect();h.resolve();await Promise.resolve();assert.equal(h.wired(),0);assert.equal(h.stopped(),1)});

test('ready starts exactly one greeting and silence continues streaming',async()=>{const h=harness();await h.hook.connect();h.resolve();await Promise.resolve();const ws=h.sockets[0];ws.readyState=1;ws.onopen();ws.onmessage({data:JSON.stringify({type:'ready'})});ws.onmessage({data:JSON.stringify({type:'ready'})});assert.equal(ws.sent.filter(m=>m.userText).length,1);const process=h.processor();for(let i=0;i<100;i++)process.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(2048)}});assert.ok(ws.sent.filter(m=>m.audio).length>50);h.hook.sendTextMessage('hello');assert.equal(ws.sent.at(-1).text,'hello');h.hook.disconnect()});
