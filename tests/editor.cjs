'use strict'
// Headless unit integration for the editor. Platform IO, clock and draw calls are simulated.
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),nodeWorker=require('node:worker_threads').Worker;
const wav=require('./logic.cjs'),load=p=>fs.readFileSync('app/src/main/assets/'+p,'utf8');
const raw=load('index.html'),elements=new Map(),mem=new Map(),urls=new Map(),events={},downloaded=[];
let uid=0,t=0,out='',exportName='',lastAudio,frames=0;
const noop=()=>{};
const ctx=new Proxy({createLinearGradient(){return {addColorStop:noop}},fillRect(x,y,w,h){assert.ok([x,y,w,h].every(Number.isFinite));frames++}}, {get:(target,prop)=>target[prop]||noop});
class El{
 constructor(id){this.id=id;this.hidden=['busy','editor','overlay','missing','toast'].includes(id);this.dataset={};this.events={};this.classList={toggle:noop};this.clientWidth=393;this.clientHeight=id==='overview'?50:524}
 set innerHTML(v){this.html=v;if(this.id==='sheet'){for(const a of v.matchAll(/<input id="([^"]+)"[^>]*value="([^"]*)"/g))get(a[1]).value=a[2]}}
 get innerHTML(){return this.html||''}
 getContext(){return ctx}
 setAttribute(k,v){this[k]=v}
 querySelector(){return get(this.id+'span')}
 addEventListener(k,f){this.events[k]=f}
 insertAdjacentHTML(){}
 setPointerCapture(){}
 getBoundingClientRect(){return {left:0,top:0}}
 click(){if(this.download)downloaded.push([this.download,urls.get(this.href)])}
 remove(){}
}
function get(id){if(!elements.has(id))elements.set(id,new El(id));return elements.get(id)}
for(const a of raw.matchAll(/ id="([^"]+)"/g))get(a[1])
class Audio{
 constructor(){this.currentTime=0;this.paused=true;this.ended=false;lastAudio=this}
 play(){this.paused=false;return Promise.resolve()}
 pause(){this.paused=true}
 removeAttribute(k){delete this[k]}
 load(){if(this.src&&this.onloadedmetadata)this.onloadedmetadata()}
}
class Worker{
 constructor(url){this.src=urls.get(url)}
 terminate(){this.dead=true;this.w?.terminate()}
 async postMessage(payload,transfer){
  const source=await this.src.text();if(this.dead)return
  this.w=new nodeWorker('const p=require("node:worker_threads").parentPort;global.self=global;self.postMessage=(data,transfer)=>p.postMessage(data,transfer);'+source+';p.on("message",data=>self.onmessage({data}));',{eval:true})
  this.w.on('message',data=>this.onmessage({data}));this.w.on('error',e=>{console.log(e);this.onerror(e)})
  this.w.postMessage(payload,transfer)
 }
}
const sandbox=vm.createContext({
 console,Worker,Blob,File,Audio,URL:{createObjectURL:b=>{urls.set(++uid,b);return uid},revokeObjectURL:k=>urls.delete(k)},
 performance:{now:()=>t},setTimeout(fn,delay){const id=setTimeout(fn,delay);id.unref();return id},clearTimeout,
 requestAnimationFrame:()=>2,cancelAnimationFrame:noop,alert:noop,
 prompt:(cmd,value)=>{if(cmd==='VN_START'){out='';exportName=value}else if(cmd==='VN_DATA')out+=value;else assert.equal(cmd,'VN_SAVE');return 'OK'},
 window:{crypto:global.crypto,addEventListener:noop,devicePixelRatio:2.6},location:{search:'?android'},
 document:{body:{append:noop},createElement:()=>new El('canvas'),title:'',querySelectorAll:()=>[],addEventListener:(k,f)=>events[k]=f,getElementById:id=>{assert.ok(elements.has(id),'Missing id '+id);return get(id)}},
 localStorage:{get length(){return mem.size},getItem:id=>mem.get(id),setItem:(id,x)=>mem.set(id,x),key:i=>[...mem.keys()][i],removeItem:id=>mem.delete(id)}
})
for(const [,p] of raw.matchAll(/<script src="(.*?)"/g))vm.runInContext(load(p),sandbox,{filename:p})
const ev=s=>vm.runInContext(s,sandbox),js=s=>JSON.parse(JSON.stringify(ev(s)));
const sim=(event,x,y,id=1)=>get('timeline').events['pointer'+event]({pointerId:id,button:0,clientX:x,clientY:y,preventDefault:noop});
const drag=(x0,y0,x1,y1)=>{sim('down',x0,y0);sim('move',x1,y1);sim('up',x1,y1)};
const tap=(x,y)=>{sim('down',x,y);sim('up',x,y)};
async function run(){
 const file=new File([wav(t=>t>.221&&t<.84?.8*Math.sin(t*2*Math.PI*220):0,6)],'Tes suara.wav',{type:'audio/wav'})
 sandbox.testFile=file;await ev('processFile(testFile)')
 assert.equal(ev('project.notes.length'),1,get('toast').textContent)
 assert.equal(ev('Player.ready()'),true);assert.equal(ev('document.title'),'OpenRhythm / Editor')
 assert.equal(ev('row()'),undefined);assert.equal(ev('project.audio.sha256.length'),64)
 ev('actions.empty();mode="add"')
 const [x,y,z]=[ev('X(500)'),ev('Y(1)'),ev('Y(2)')]
 drag(x,y,ev('X(1100)'),y);assert.equal(ev('row().t'),500);assert.equal(ev('row().end'),1100)
 tap(x,z);assert.deepEqual(js('row().lanes'),[1,2])
 ev('mode="move"');drag(x,z,x+21,ev('Y(4)'));assert.equal(ev('row().t'),600)
 assert.equal(ev('row().end'),1200);assert.deepEqual(js('row().lanes'),[1,4])
 drag(ev('X(1200)'),y,ev('X(1030)'),y);assert.equal(ev('row().end'),1030)
 ev('actions.plus10()');assert.equal(ev('row().t'),610)
 ev('actions.undo()');assert.equal(ev('row().t'),600)
 ev('actions.redo()');assert.equal(ev('row().t'),610)
 ev('mode="erase"');tap(ev('X(610)'),y);assert.deepEqual(js('row().lanes'),[4])
 ev('actions.edit()');assert.equal(get('at').value,'0.610')
 get('at').value='1.230';get('length').value='360';ev('actions.apply()')
 assert.equal(ev('row().t'),1230);assert.equal(ev('row().end'),1590)
 ev('actions.scan()');await ev('actions.rescan()');assert.equal(ev('project.notes[0].t<250'),true)
 ev('actions.undo()');assert.equal(ev('row().t'),1230)
 ev('actions.loop();seek(2600);actions.loop();actions.speed()');assert.equal(ev('Player.speed()'),.75)
 await ev('actions.play()');assert.equal(lastAudio.paused,false)
 lastAudio.currentTime=2.67;ev('tick()');assert.equal(lastAudio.currentTime,1.23)
 ev('actions.loop();mode="rec";selected=-1;refresh()')
 lastAudio.currentTime=2.327;t=100;sim('down',243,y,1)
 lastAudio.currentTime=2.345;t=124;sim('down',230,z,2)
 lastAudio.currentTime=2.81;t=610;sim('up',230,z,2);sim('up',243,y,1)
 assert.equal(ev('project.notes.length'),2)
 assert.equal(ev('row().lanes.length'),2);assert.equal(ev('row().end'),2810)
 lastAudio.currentTime=3.1;t=900;tap(130,z)
 assert.equal(ev('project.notes.length'),3);assert.equal(ev('row().end'),0)
 get('timeline').clientHeight=174;get('timeline').clientWidth=852;ev('resizeBoard();actions.export()')
 assert.equal(exportName,'Tes suara.gv.json');assert.ok(frames>300)
 const check=JSON.parse(out)
 assert.deepEqual(check.chart,[[1.23,4,1.59,0],[2.327,2,2.81,0],[2.327,1,2.81,0],[3.1,2,0,0]])
 assert.equal(lastAudio.paused,true)
 ev('actions.home()');assert.equal(ev('project'),null)
 await ev('actions.load({dataset:{id:Vault.list()[0].id}})')
 assert.deepEqual(js('Chart.out(project)'),check)
 ev('actions.home()')
 await get('json').onchange({target:{files:[new File([out],exportName)]}})
 assert.deepEqual(js('Chart.out(project)'),check);assert.equal(get('missing').hidden,false)
 sandbox.bad=new File([wav(()=>0,6)],'bad.wav')
 await ev('processFile(bad,"link")');assert.equal(ev('Player.ready()'),false)
 await ev('processFile(testFile,"link")');assert.equal(ev('Player.ready()'),true)
 assert.deepEqual(js('Chart.out(project)'),check)
 ev('seek(1800);actions.loop();seek(2900);actions.loop();actions.emptyLoop()')
 assert.equal(ev('project.notes.length'),2)
 ev('actions.undo()');assert.deepEqual(js('Chart.out(project)'),check)
 ev('actions.home()')
 const worker=sandbox.Worker
 sandbox.Worker=class{constructor(){throw Error('No worker')}}
 const wait=sandbox.setTimeout;sandbox.setTimeout=setTimeout;
 await ev('processFile(testFile)')
 assert.equal(ev('project.notes.length'),1)
 sandbox.Worker=worker;sandbox.setTimeout=wait
 ev('actions.home()')

 console.log('Worker, editor, hold, move, chord, history, simulated playback, record, loop, JSON and relink OK',frames,'draws')
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
