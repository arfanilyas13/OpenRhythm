'use strict';
const board=$('timeline'),overview=$('overview'),ctx=board.getContext('2d',{alpha:false}),mini=overview.getContext('2d');
const backing=document.createElement('canvas'),peakCtx=backing.getContext('2d');
let width=0,height=0,ow=0,oh=0,rail=0,head=0,scaleTop=0,pad=0,playX=0,pixel=1,cacheWave,drag=null,overviewDrag=null;
const records=new Map();
const center=()=>drag?.freeze??pos;
const X=t=>playX+(t-center())*zoom,T=x=>center()+(x-playX)/zoom,Y=l=>head+(l+.5)*pad;
const rect=(c,x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
function stroke(c,x,y,x2,y2,col,s=1){c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.lineWidth=s;c.strokeStyle=col;c.stroke()}
function circle(c,x,y,r,col,outline=0){
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);
 if(outline){c.lineWidth=outline;c.strokeStyle=col;c.stroke()}else{c.fillStyle=col;c.fill()}
}
function label(c,t,x,y,col,size=11,align='center',font='Mono'){
 c.fillStyle=col;c.font=size+'px '+font+', monospace';c.textBaseline='middle';c.textAlign=align;c.fillText(t,x,y)
}
function size(el,c,w,h){el.width=Math.round(w*pixel);el.height=Math.round(h*pixel);c.setTransform(pixel,0,0,pixel,0,0)}
function resizeBoard(){
 if(!project)return;
 drag=null;overviewDrag=null;records.clear();
 pixel=Math.min(2.5,window.devicePixelRatio||1);
 width=board.clientWidth;height=board.clientHeight;ow=overview.clientWidth;oh=overview.clientHeight;
 if(!width||!height)return;
 size(board,ctx,width,height);size(overview,mini,ow,oh);size(backing,peakCtx,ow,oh);
 rail=width<400?44:52;scaleTop=height<230?17:24;
 head=Math.round(Math.min(100,Math.max(25,height*.19)));pad=(height-head)/5;
 playX=rail+(width-rail)*.29;cacheWave=null;draw()
}
function waveform(c,w,y,h,t0,t1,col){
 if(!wave||!w||t1<=t0)return;
 const step=(t1-t0)/w/2;
 c.fillStyle=col;
 for(let x=0;x<w;x++){
  const start=t0/2+x*step;
  if(start+step<0||start>wave.length)continue;
  let peak=0;
  for(let i=Math.max(0,Math.floor(start)),stop=Math.min(wave.length,Math.ceil(start+step));i<stop;i++)peak=Math.max(peak,wave[i]);
  const span=Math.max(.6,Math.pow(peak,.66)*h*.48);
  c.fillRect(x,y-span,1.08,span*2)
 }
}
function drawOverview(){
 if(!ow||!oh)return;
 if(cacheWave!==wave){
  peakCtx.clearRect(0,0,ow,oh);
  waveform(peakCtx,ow,oh/2,oh-3,0,project.duration,'#4498af');cacheWave=wave
 }
 const x=t=>ow*t/project.duration,at=x(pos);
 mini.clearRect(0,0,ow,oh);
 if(wave)mini.drawImage(backing,0,0,ow,oh);else stroke(mini,0,oh/2,ow,oh/2,'#243347');
 rect(mini,0,0,at,oh,'#52cfdf13');
 if(loopA!=null){
  if(loopB!=null)rect(mini,x(loopA),0,x(loopB-loopA),oh,'#ffde5040');
  for(const t of [loopA,loopB])if(t!=null)rect(mini,x(t),0,1.6,oh,'#fff0a3');
 }
 const a=x(T(rail)),b=x(T(width));rect(mini,a,0,Math.max(b-a,2),oh,'#bdefff4d');
 mini.strokeStyle='#aff4ff';mini.lineWidth=1;mini.strokeRect(a,.5,b-a,oh-1);
 rect(mini,Math.min(ow-2,at-1),0,2.4,oh,'#ffdb52')
}
function gem(x,y,r,l,chosen,manual){
 const color=colors[l],c=ctx;
 if(chosen){circle(c,x,y,r+4,'#ffffff',1.9);circle(c,x,y,r+2,color+'28',3)}
 circle(c,x,y+1,r+1,'#070c15');
 const g=c.createLinearGradient(x,y-r,x,y+r);
 g.addColorStop(0,'#f2fff9');g.addColorStop(.28,color);g.addColorStop(.7,color);g.addColorStop(1,'#20283c');
 circle(c,x,y,r,g);circle(c,x,y,r-.25,color,1.25);
 circle(c,x,y,r*.68,'#ffffff60',.8);
 if(manual){
  stroke(c,x-.36*r,y,x-.07*r,y+.24*r,'#142339',1.7);
  stroke(c,x-.07*r,y+.24*r,x+.39*r,y-.28*r,'#142339',1.7)
 }else circle(c,x,y-.1*r,r*.25,'#ffffffeb');
}
function drawNote(r,active=false){
 const x=X(r.t),to=r.end?X(r.end):x;
 if(to<rail-25||x>width+25)return;
 const radius=clamp(Math.min(16,pad*.33,zoom*58),4,16);
 const y0=Y(r.lanes[0]),y1=Y(r.lanes[r.lanes.length-1]);
 if(r.lanes.length>1)stroke(ctx,x,y0,x,y1,active?'#fff':'#dceafaad',2.2);
 for(const l of r.lanes){
  const y=Y(l),color=colors[l];
  if(r.end){
   const h=radius*.84;
   const grad=ctx.createLinearGradient(0,y-h*.5,0,y+h*.5);
   grad.addColorStop(0,color+'80');grad.addColorStop(.38,'#f0fcff');grad.addColorStop(.52,color);grad.addColorStop(1,color+'6b');
   rect(ctx,x,y-h/2,to-x,h,grad);
   circle(ctx,to,y,h*.72,color);circle(ctx,to,y,h*.39,'#142135');
   if(active)circle(ctx,to,y,h*.72+2,'#fff',1.7);
  }
  if(x>=rail-22)gem(x,y,radius,l,active,r.manual);
 }
}
function draw(){
 if(!project)return;
 $('clock').textContent=mm(pos);
 if(!height||!width||pad<=0)return;
 drawOverview();
 const rows=project.notes,ms0=T(rail),ms1=T(width),from=Math.max(0,ms0),to=Math.min(ms1,project.duration);
 const c=ctx;
 rect(c,0,0,width,height,'#0b111e');
 c.save();c.beginPath();c.rect(rail,0,width-rail,height);c.clip();
 for(let l=0;l<5;l++){
  rect(c,rail,head+pad*l,width,pad,colors[l]+(l%2?'08':'0c'));
  stroke(c,rail,Y(l),width,Y(l),colors[l]+'38');
  stroke(c,rail,head+pad*l,width,head+pad*l,'#28374d')
 }
 if(ms0<0)rect(c,rail,0,X(0)-rail,height,'#040912b5');
 if(ms1>project.duration)rect(c,X(project.duration),0,width,height,'#040912cf');
 if(loopA!==null){
  if(loopB!==null)rect(c,X(loopA),0,X(loopB)-X(loopA),height,'#ffdb4a0c');
  for(const t of [loopA,loopB])if(t!==null){
   rect(c,X(t)-1,0,2,height,'#ffde53ab');label(c,t===loopA?'A':'B',X(t)+6,head-8,'#ffde53',11,'left')
  }
 }
 let grid=240000/(project.bpm*(snap||4));
 while(grid*zoom<7)grid*=2;
 for(let k=Math.ceil((from-project.offset)/grid);k<=(to-project.offset)/grid;k++){
  const x=X(project.offset+k*grid);stroke(c,x,head,x,height,k%4?'#233048':'#3c4d64',k%4?.85:1.4)
 }
 const step=[50,100,200,250,500,1000,2000,2500,5000].find(v=>v*zoom>60)||5000;
 for(let t=Math.ceil(from/step)*step;t<=to;t+=step){
  const x=X(t);stroke(c,x,0,x,6,'#657d9b');label(c,mm(t,step<1000).slice(0,step<1000?8:5),x+4,scaleTop/2,'#9cafc7',10,'left')
 }
 waveform(c,width,(head+scaleTop)/2,head-scaleTop-1,T(0),ms1,'#4fd7de');
 const start=Math.max(0,Chart.locate(rows,ms0-25/zoom)-1),end=Chart.locate(rows,ms1+25/zoom);
 for(let i=start;i<end;i++)if(i!==selected)drawNote(rows[i]);
 if(row()&&!drag?.preview)drawNote(row(),true);
 if(drag?.preview)drawNote(drag.preview,true);
 for(const rec of records.values()){
  drawNote({t:rec.t,end:pos>rec.t+100?pos:0,lanes:[rec.lane]},true)
 }
 const at=X(pos),tint=mode==='rec'?'#ff6678':'#ffdc53';
 rect(c,at-4,0,8,height,tint+'1a');rect(c,at-1,0,2,height,tint);
 c.beginPath();c.moveTo(at-6,0);c.lineTo(at+6,0);c.lineTo(at,9);c.closePath();c.fillStyle=tint;c.fill();
 c.restore();rect(c,0,0,rail,height,'#111b2b');
 label(c,'WAV',rail/2,head/2,'#7e9ab5',10);
 for(let l=0;l<5;l++){
  const y=Y(l),on=[...records.values()].some(r=>r.lane===l);
  const r=Math.max(4,Math.min(15,pad*.38));
  if(on)rect(c,0,y-pad/2,rail,pad,colors[l]+'45');
  circle(c,rail/2,y,r,mode==='rec'?colors[l]:colors[l]+'1c');circle(c,rail/2,y,r,colors[l],1.45);
  label(c,String(l+1),rail/2,y,mode==='rec'?'#0c1120':colors[l],Math.min(14,r*1.32))
 }
 stroke(c,rail,0,rail,height,'#33455d')
}
function xy(el,e){const box=el.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top]}
function laneAt(y){return clamp(Math.floor((y-head)/pad),0,4)}
function findNote(x,l){
 const notes=project.notes,t=T(x),w=clamp(pad*.44,11,21)/zoom;
 let hit=null,best=w;
 for(let i=Math.max(0,Chart.locate(notes,t-w)-1);i<notes.length&&notes[i].t<=t+w;i++){
  const r=notes[i];if(!r.lanes.includes(l))continue;
  const d=Math.abs(r.t-t),tail=r.end?Math.abs(r.end-t):Infinity;
  if(d<=best){hit={index:i,tail:false};best=d}
  if(tail<best){hit={index:i,tail:true};best=tail}
  if(!hit&&r.t<t&&t<r.end)hit={index:i,tail:false};
 }
 return hit
}
function attempt(fn){try{return fn()}catch(e){toast(e.message);refresh()}}
function addEvent(t,end,lane){
 const r={t,end,lanes:[lane]};return modify(r,-1,true);
}
function startDrag(e){
 if(!project||drag||e.button>0)return;
 e.preventDefault();const [x,y]=xy(board,e),lane=laneAt(y);
 board.setPointerCapture(e.pointerId);
 if(y>=head&&(mode==='rec'||x<rail)){
  if(mode==='rec'&&!Player.playing()){toast('Tekan Putar dulu, lalu ketuk jalurnya.');return}
  if(mode==='add'||mode==='rec'){
   let t=quant(Player.playing()?Player.time():pos);
   for(const other of records.values())if(other.lane!==lane&&Math.abs(t-other.t)<Chart.gap)t=other.t;
   records.set(e.pointerId,{t,lane,started:performance.now()});draw();return
  }
  toast('Pilih Tambah atau Rekam untuk memakai tombol jalur.');return
 }
 if(records.size)return;
 const hit=y>=head?findNote(x,lane):null;
 const d=drag={id:e.pointerId,x,y,lane,origin:pos,freeze:pos,moved:false,kind:'pan'};
 if(y<head)return;
 if(mode==='erase'){d.kind='erase';d.index=hit?.index;return}
 if(mode==='add'){
  const t=quant(T(x));d.kind='add';selected=-1;d.preview={t,end:0,lanes:[lane]};draw();return
 }
 if(hit){
  selected=hit.index;d.kind=hit.tail?'tail':'move';d.orig=Chart.clone(row());d.index=selected;refresh()
 }
}
function onDrag(e){
 const d=drag;if(!d||d.id!==e.pointerId||!project)return;
 const [x,y]=xy(board,e),delta=x-d.x;
 if(!d.moved&&Math.hypot(delta,y-d.y)<5)return;
 d.moved=true;
 if(d.kind==='pan'){
  d.freeze=null;seek(d.origin-delta/zoom);return
 }
 if(d.kind==='erase')return;
 if(d.kind==='add'){
  const end=quant(T(x));d.preview.end=end-d.preview.t>=80?end:0;
 }else if(d.orig){
  const n=d.preview=Chart.clone(d.orig);
  if(d.kind==='tail'){
   const end=quant(d.orig.end+delta/zoom);n.end=end-n.t>=80?end:0
  }else{
   n.t=quant(n.t+delta/zoom);if(n.end)n.end=clamp(n.end+n.t-d.orig.t,0,project.duration);
   const l=laneAt(y);if(!n.lanes.includes(l))n.lanes[n.lanes.indexOf(d.lane)]=l;
  }
 }
 draw()
}
function stopDrag(e,cancel=false){
 const rec=records.get(e.pointerId);
 if(rec){
  records.delete(e.pointerId);
  if(!cancel){
   const end=quant(Player.ready()?Player.time():pos);
   const hold=performance.now()-rec.started>=175&&end-rec.t>=80;
   attempt(()=>addEvent(rec.t,hold?end:0,rec.lane))
  }
  draw();return
 }
 const d=drag;if(!d||e.pointerId!==d.id)return;
 if(!cancel)onDrag(e);drag=null;
 if(!cancel)attempt(()=>{
  if(d.kind==='pan'){
   if(!d.moved){selected=-1;seek(d.origin+(d.x-playX)/zoom)}
  }else if(d.kind==='erase'){
   if(!d.moved&&d.index!==undefined)removeNote(d.index,d.lane)
  }else if(d.kind==='add'){modify(d.preview,-1,true)}
  else if(d.moved)modify(d.preview,d.index);
 });
 refresh()
}
board.addEventListener('pointerdown',startDrag);
board.addEventListener('pointermove',onDrag);
board.addEventListener('pointerup',e=>stopDrag(e));
board.addEventListener('pointercancel',e=>stopDrag(e,true));
board.addEventListener('lostpointercapture',e=>stopDrag(e,true));
function swipe(e){if(overviewDrag===e.pointerId&&project)seek(xy(overview,e)[0]/ow*project.duration)}
overview.onpointerdown=e=>{if(!project||drag)return;overviewDrag=e.pointerId;overview.setPointerCapture(e.pointerId);swipe(e)};
overview.onpointermove=swipe;overview.onlostpointercapture=()=>{overviewDrag=null};
window.addEventListener('resize',resizeBoard);
if(window.ResizeObserver)new ResizeObserver(resizeBoard).observe(board);
if(document.fonts)document.fonts.ready.then(draw);

