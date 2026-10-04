const Module=require('node:module');
const load=Module._load;
Module._load=function(name,...args){
 if(name==='@google/genai') return {
  Modality:{AUDIO:'AUDIO'},HarmCategory:{},HarmBlockThreshold:{},
  GoogleGenAI:class {constructor(){this.models={generateContent:async()=>{throw Error('simulated provider failure')}};this.live={connect:async({callbacks})=>{
   queueMicrotask(()=>callbacks.onmessage({setupComplete:{}}));
   const reply=()=>setTimeout(()=>callbacks.onmessage({serverContent:{modelTurn:{parts:[{inlineData:{data:'AAAA',mimeType:'audio/pcm;rate=24000'}}]},outputTranscription:{text:'hello'},turnComplete:true}}),5);
   return {sendClientContent({turns}){const text=turns[0].parts[0].text;if(text==='reject')throw Error('simulated forwarding failure');if(text!=='stall')reply()},sendRealtimeInput(input){if('endOfTurn' in input)throw Error('unsupported endOfTurn');if(input.audioStreamEnd)reply()},close(){}};
  }}}}
 };
 return load.call(this,name,...args);
};
