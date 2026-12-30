'use strict';
function voltTask(self){
 self.onmessage=async e=>{
  const {buffer,options,existing}=e.data;
  let prev=-1;
  const progress=p=>{const percent=Math.floor(p*100);if(prev!==percent){self.postMessage({percent});prev=percent}};
  try{
   if(options.pcm){
    const {L,R}=voltDSP().read(buffer),n=L.length,out=new ArrayBuffer(44+n*4),v=new DataView(out);
    function tag(p,x){for(let i=0;i<x.length;i++)v.setUint8(p+i,x.charCodeAt(i))}
    const u=(p,x)=>v.setUint32(p,x,true),s=(p,x)=>v.setInt16(p,x,true);
    tag(0,'RIFF');u(4,n*4+36);tag(8,'WAVE');tag(12,'fmt ');u(16,16);s(20,1);s(22,2);
    u(24,12000);u(28,48000);s(32,4);s(34,16);tag(36,'data');u(40,n*4);
    for(let i=0;i<n;i++){s(44+i*4,L[i]*32766);s(46+i*4,R[i]*32766)}
    self.postMessage({pcm:out,done:true},[out]);return;
   }
   let sha=null;
   if(self.crypto&&self.crypto.subtle)try{sha=Array.from(new Uint8Array(await self.crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('')}catch(_){}
   const useExisting=existing&&existing.includes(sha);
   const out=voltDSP().analyse(buffer,{...options,waveOnly:useExisting||options.waveOnly},progress);
   self.postMessage({...out,sha,done:true},[out.wave.buffer]);
  }catch(err){self.postMessage({error:err.message||'WAV tidak terbaca.'})}
 };
}
function runWorker(buffer,options,onProgress,existing,abort){
 const script="'use strict';\n"+voltDSP.toString()+'\n('+voltTask.toString()+')(self);';
 const url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
 return new Promise((resolve,reject)=>{
  let worker;
  try{
   worker=new Worker(url);
   abort.cancel=()=>{worker.terminate();reject(new Error('Dibatalkan'))};
   worker.onerror=()=>{worker.terminate();reject(Object.assign(new Error('Worker tidak aktif.'),{workerFailed:true}))};
   worker.onmessage=({data})=>{
    if(data.done||data.error){worker.terminate();if(data.error)reject(new Error(data.error));else resolve(data)}
    else onProgress(data.percent);
   };
   worker.postMessage({buffer,options,existing},[buffer]);
  }catch(err){if(worker)worker.terminate();reject(Object.assign(new Error(err.message),{workerFailed:true}))}
 }).finally(()=>URL.revokeObjectURL(url));
}
async function analyseAsync(buffer,options,onProgress=()=>{},existing=[],abort={},file=null){
 try{return await runWorker(buffer,options,onProgress,existing,abort)}
 catch(err){
  if(!err.workerFailed||!file||abort.aborted)throw err;
  // Some Android WebViews disable Blob workers on packaged local pages.
  // Use the identical analyser once on the page if the worker cannot start.
  const localBuffer=buffer.byteLength?buffer:await file.arrayBuffer();
  if(abort.aborted)throw Error('Dibatalkan');
  return new Promise((resolve,reject)=>{
   const target={crypto:window.crypto,postMessage(data){
    if(data.done)resolve(data);else if(data.error)reject(Error(data.error));else onProgress(data.percent)
   }};
   abort.cancel=()=>reject(Error('Dibatalkan'));
   voltTask(target);
   setTimeout(()=>{if(!abort.aborted)target.onmessage({data:{buffer:localBuffer,options,existing}}).catch(reject)},10)
  })
 }
}
const Vault=(()=>{
 const prefix='vn-chart-',memory=new Map();
 let db;
 function connect(){
  if(!db)db=new Promise((resolve,reject)=>{
   const req=indexedDB.open('OpenRhythm',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('wav');
   req.onerror=req.onblocked=()=>reject(Error('Penyimpanan WAV tidak tersedia.'));
   req.onsuccess=()=>resolve(req.result);
  });
  return db;
 }
 async function audio(mode,data){
  const base=await connect();
  return new Promise((resolve,reject)=>{
   const tx=base.transaction('wav',mode==='get'?'readonly':'readwrite'),s=tx.objectStore('wav');
   let req;if(mode==='get')req=s.get('last');
   if(mode==='set')s.put(data,'last');
   if(mode==='del')s.delete('last');
   tx.oncomplete=()=>resolve(req&&req.result);
   tx.onabort=tx.onerror=()=>reject(Error('Cache WAV penuh.'));
  });
 }
 function get(id){
  if(memory.has(id))return memory.get(id);
  try{return JSON.parse(localStorage.getItem(prefix+id))}catch(_){return null}
 }
 function save(id,p,time){
  const rec={id,time:Math.round(time),changed:Date.now(),chart:Chart.out(p)};
  try{localStorage.setItem(prefix+id,JSON.stringify(rec));memory.delete(id);return true}
  catch(_){memory.set(id,rec);return false}
 }
 function list(){
  const ids=new Set(memory.keys());
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith(prefix))ids.add(k.slice(prefix.length))}}catch(_){}
  return [...ids].map(get).filter(r=>r&&r.chart&&typeof r.chart.title==='string'&&/^[a-z0-9-]+$/.test(r.id)).sort((a,b)=>b.changed-a.changed);
 }
 async function remove(id){
  const r=get(id);if(!r)return;
  try{localStorage.removeItem(prefix+id)}catch(_){}
  memory.delete(id);
  try{
   const last=await audio('get');
   if(last&&last.sha===r.chart.audio.sha256&&!list().some(x=>x.chart.audio.sha256===last.sha))await audio('del');
  }catch(_){}
 }
 return {save,list,remove,get,audio};
})();
const Player=(()=>{
 let media=null,url='',source=null,rate=1,loaded=false,decoding=false;
 const ready=()=>loaded,playing=()=>!!(media&&!media.paused&&!media.ended),time=()=>media?Math.round(media.currentTime*1000):0;
 function destroy(){
  if(media){media.pause();media.onloadedmetadata=media.onended=media.onerror=null;media.removeAttribute('src');media.load()}
  if(url)URL.revokeObjectURL(url);
  media=null;url='';source=null;loaded=false;decoding=false;
 }
 function changeRate(x){
  rate=x;
  if(media){media.preservesPitch=true;media.playbackRate=x;media.defaultPlaybackRate=x}
 }
 function jump(ms){if(loaded)media.currentTime=Math.max(0,ms/1000)}
 function play(){return media.play()}
 function pause(){if(media)media.pause()}
 function attach(file){
  destroy();source=file;
  const a=media=new Audio();
  a.preload='auto';
  function setup(wav){if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(wav);a.src=url;a.load()}
  a.onloadedmetadata=()=>{if(media!==a)return;loaded=true;changeRate(rate);jump(pos);refresh()};
  a.onended=()=>{if(media===a)audioEnded()};
  a.onerror=async()=>{
   if(media!==a)return;
   loaded=false;
   if(!decoding){
    decoding=true;
    try{
     const bytes=await file.arrayBuffer();
     if(a!==media)return;
     const {pcm}=await analyseAsync(bytes,{pcm:true},()=>{},[],{},file);
     if(a===media){setup(new Blob([pcm],{type:'audio/wav'}));return}
    }catch(_){}
   }
   if(a===media){toast('WAV tidak bisa diputar. Coba WAV PCM 16-bit.');refresh()}
  };
  setup(file);
 }
 return {attach,destroy,jump,ready,playing,time,play,pause,changeRate,speed:()=>rate,file:()=>source};
})();
