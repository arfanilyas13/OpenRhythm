'use strict';
const Chart=(()=>{
 const format='GuitarVoltage.NoteChart',version=1,gap=50,guard=25,minHold=80;
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),error=m=>{throw Error(m)};
 function clone(e){return {...e,lanes:[...e.lanes]}}
 function valid(l){return Array.isArray(l)&&l.length>=1&&l.length<=2&&new Set(l).size===l.length&&l.every(x=>Number.isInteger(x)&&x>=0&&x<5)}
 function check(rows,duration){
  if(!Number.isInteger(duration)||duration<80||duration>1800000||rows.length>24000)error('Durasi atau jumlah not di luar batas.');
  let t=-gap,end=-guard;
  for(const n of rows){
   if(!Number.isInteger(n.t)||n.t<0||n.t>=duration||!Number.isInteger(n.end)||!valid(n.lanes))error('Waktu atau jalur not tidak valid.');
   if(n.t-t<gap)error('Not terlalu dekat. Sisakan 50 ms atau gabungkan sebagai akor.');
   if(n.t-end<guard||n.end&&(n.end-n.t<minHold||n.end>duration))error('Hold melewati not selanjutnya atau terlalu pendek.');
   t=n.t;end=n.end;
  }
  return rows;
 }
 function fromGame(song){return song.data.map(([t,l,c,end,key,span])=>({t,end,lanes:c<0?[l]:[l,c],key,upper:span?key+span:0,manual:false}))}
 function out(p){
  const rows=check(p.notes,p.duration);
  return {format,version,app:'OpenRhythm 1.0.0',title:p.title,songId:p.songId||null,audio:p.audio,durationMs:p.duration,bpm:p.bpm,gridOffsetMs:p.offset,
   difficulty:'expert',laneCount:5,unit:'seconds',source:p.source,
   chart:rows.flatMap(r=>r.lanes.map(l=>[r.t/1000,l,r.end/1000,0])),
   cues:rows.map(r=>[r.t,r.key||0,r.upper||0,r.manual?1:0,Number.isFinite(r.confidence)?r.confidence:null])}
 }
 function parse(o){
  if(!o||o.format!==format||o.version!==version||!Array.isArray(o.chart)||o.chart.length>48000||o.laneCount!==5||o.unit!=='seconds')error('Pilih JSON hasil ekspor OpenRhythm.');
  const rows=[],extra=new Map(),pitch=x=>Number.isInteger(x)&&x>=1&&x<=127?x:0;
  if(Array.isArray(o.cues))for(const c of o.cues)if(Array.isArray(c))extra.set(c[0],{key:pitch(c[1]),upper:pitch(c[2]),manual:c[3]===1,confidence:Number.isFinite(c[4])?clamp(c[4],0,100):undefined});
  let prev;
  for(const v of o.chart){
   if(!Array.isArray(v)||v.length!==4||!v.every(Number.isFinite)||v[3]!==0)error('Format not tidak valid.');
   const t=Math.round(v[0]*1000),end=Math.round(v[2]*1000);
   if(prev&&t===prev.t){if(end!==prev.end)error('Durasi akor harus sama.');prev.lanes.push(v[1])}
   else{prev={t,lanes:[v[1]],end,...extra.get(t)};rows.push(prev)}
  }
  check(rows,o.durationMs);
  const a=o.audio||{},num=v=>Number.isFinite(v)&&v>0?v:0;
  return {title:String(o.title||'Chart gitar').slice(0,90),songId:typeof o.songId==='string'&&/^[\w-]{1,48}$/.test(o.songId)?o.songId:null,
   duration:o.durationMs,bpm:clamp(num(o.bpm)||120,30,300),offset:Math.round(clamp(Number(o.gridOffsetMs)||0,-o.durationMs,o.durationMs)),
   audio:{name:String(a.name||'Gitar.wav').slice(0,200),sha256:typeof a.sha256==='string'&&/^[a-f0-9]{64}$/.test(a.sha256)?a.sha256:null,
    size:num(a.size),rate:num(a.rate),channels:num(a.channels),bits:num(a.bits),frames:num(a.frames)},
   notes:rows,source:String(o.source||'import').slice(0,48)}
 }
 function locate(rows,t){let l=0,h=rows.length;while(l<h){let m=(l+h)>>1;if(rows[m].t<t)l=m+1;else h=m}return l}
 function closest(rows,t){let j=locate(rows,t);return !j?0:j===rows.length||t-rows[j-1].t<rows[j].t-t?j-1:j}
 function transact(p,event,old=-1,merge=false){
  const r=clone(event),arr=p.notes.slice();
  if(old>=0)arr.splice(old,1);
  let j=locate(arr,r.t),near=arr[closest(arr,r.t)];
  if(merge&&near&&Math.abs(near.t-r.t)<gap){
   if(near.lanes.some(l=>r.lanes.includes(l)))error('Not di jalur ini sudah ada.');
   if(near.lanes.length+r.lanes.length>2)error('Maksimal dua jalur per akor.');
   j=arr.indexOf(near);arr.splice(j,1);r.lanes=[...near.lanes,...r.lanes];r.t=near.t;r.end=Math.max(near.end,r.end);r.key=near.key||r.key;r.upper=0;
  }
  if(!valid(r.lanes))error('Pilih satu atau dua jalur berbeda.');
  if(r.t<0||r.t>=p.duration)error('Di luar durasi WAV.');
  const a=arr[j-1],b=arr[j];
  if(a&&r.t-a.t<gap||b&&b.t-r.t<gap)error('Jarak minimum antarnot 50 ms.');
  if(a&&a.end>r.t-guard)arr[j-1]={...a,end:r.t-guard-a.t>=minHold?r.t-guard:0,manual:true};
  r.end=Math.min(r.end,b?b.t-guard:p.duration);
  if(r.end-r.t<minHold)r.end=0;
  if(r.lanes.length===1)r.upper=0;
  r.manual=true;r.confidence=undefined;
  arr.splice(j,0,r);
  return {notes:check(arr,p.duration),index:j};
 }
 return {check,parse,out,fromGame,locate,closest,transact,clamp,clone,minHold,gap,guard};
})();
if(typeof module!=='undefined')module.exports=Chart;
