'use strict'
const assert=require('node:assert/strict'),fs=require('fs'),{createHash}=require('crypto')
const C=require('../app/src/main/assets/chart.js'),d=require('../app/src/main/assets/engine.js')()

function wav(signal=()=>0,seconds=1.5,rate=48000,channels=1,bits=16,flt=false){
 const size=bits/8,frames=Math.round(rate*seconds),stride=size*channels,len=frames*stride,b=Buffer.alloc(44+len)
 const u=(p,n)=>b.writeUInt32LE(n,p),s=(p,n)=>b.writeUInt16LE(n,p)
 b.write('RIFF');u(4,len+36);b.write('WAVEfmt ',8);u(16,16);s(20,flt?3:1);s(22,channels);u(24,rate);u(28,rate*stride);s(32,stride);s(34,bits);b.write('data',36);u(40,len)
 for(let i=0;i<frames;i++)for(let c=0;c<channels;c++){
  const y=signal(i/rate,c),off=44+i*stride+c*size
  if(flt){if(bits===32)b.writeFloatLE(y,off);else b.writeDoubleLE(y,off)}
  else if(bits===8)b.writeUInt8(Math.floor(128+y*127),off)
  else b.writeIntLE(Math.round(y*(2**(bits-1)-1)),off,size)
 }
 return b.buffer
}
function run(){
 let p={title:'A&B⚡',duration:2000,audio:{name:'audio.wav',rate:48000,channels:2,bits:16,frames:96000,sha256:null,size:384044},bpm:120,offset:5,source:'test',notes:[]}
 let add=(t,l,end,old=-1,merge=true)=>{p.notes=C.transact(p,{t,lanes:[l],end},old,merge).notes}
 add(300,0,1050);add(315,1,1020)
 assert.deepEqual(p.notes[0].lanes,[0,1]);assert.equal(p.notes.length,1)
 assert.throws(()=>add(330,4,0));assert.throws(()=>add(325,0,0))
 add(390,4,0);assert.equal(p.notes[0].end,0);add(730,3,1410)
 add(500,1,805,1,false);assert.equal(p.notes[1].end,705)
 assert.throws(()=>add(520,1,0,0,false));assert.throws(()=>add(2001,2,0))
 const q=C.out(p);assert.deepEqual(C.out(C.parse(JSON.parse(JSON.stringify(q)))),q)
 assert.throws(()=>C.parse({...q,chart:[[.2,8,0,0]]}));assert.throws(()=>C.parse({}))
 assert.throws(()=>d.read(new ArrayBuffer(22)))
 for(const bits of [8,16,24,32,32.1,64.1]){
  const src=d.read(wav(()=>0,.33,44100,2,Math.floor(bits),!Number.isInteger(bits)))
  assert.equal(src.info.duration,330);assert.ok(!src.L.some(x=>x))
 }
 assert.equal(d.analyse(wav()).notes.length,0)
 const tone=(f,t)=>Math.sin(2*Math.PI*f*t),tests={
  impulse:t=>{for(let a of [.141,.241,.336,.432,.675])if(t>=a&&t<a+.068)return .8*tone(220,t-a)*Math.exp(-28*(t-a));return 0},
  hold:t=>t>.21&&t<1.16?.7*tone(220,t):0,
  bend:t=>t>.16&&t<1.33?.7*Math.sin(2*Math.PI*330*t+1.6*Math.sin(11*Math.PI*t)):0,
  pair:t=>t>.17&&t<1.19?.45*(tone(220,t)+tone(277,t)):0,
  phase:(t,c)=>t>.17&&t<1.1?.6*tone(300,t)*(c?1:-1):0
 }
 for(let [name,s] of Object.entries(tests)){
  const r=d.analyse(wav(s,1.5,48000,2),{sense:74,pair:39,hold:320})
  C.check(r.notes,r.info.duration)
  console.log(name,r.notes.map(x=>[x.t,x.end,x.key,x.lanes.join('')]))
  if(name==='impulse'){assert.equal(r.notes.length,5);assert.ok(r.notes.every((x,i)=>!x.end&&Math.abs(x.t-[141,241,336,432,675][i])<20));continue}
  assert.equal(r.notes.length,1);assert.ok(r.notes[0].end>950)
  if(name==='pair'){const [a,b]=r.notes[0].lanes;assert.equal(Math.abs(a-b),1)}
 }

}
module.exports=wav;if(require.main===module)run()
