'use strict';
// Millisecond clock starts at WAV sample 0. Analysis lives in a worker.
function voltDSP(){
 const clip=(x,l,h)=>Math.max(l,Math.min(h,x)),fail=m=>{throw Error(m)},db=x=>20*Math.log10(x+1e-10);
 function read(buffer,progress=()=>{}){
  const v=new DataView(buffer),u=i=>v.getUint32(i,true),s=i=>v.getUint16(i,true),tag=i=>String.fromCharCode(...new Uint8Array(buffer,i,4));
  if(v.byteLength<44||tag(0)!=='RIFF'||tag(8)!=='WAVE')fail('Pilih WAV asli berformat PCM atau float.');
  let f=0,len=0,off=0,fmt=0;
  for(let p=12;p+8<=v.byteLength;){
   const id=tag(p),n=u(p+4);p+=8;
   if(id==='fmt '&&n>=16&&p+n<=v.byteLength){f=p;fmt=n}
   if(id==='data'&&n){off=p;len=n}
   if(f&&off)break;
   p+=n+(n&1);
  }
  if(!f||!off||off+len>v.byteLength)fail('Bagian audio WAV hilang atau file terpotong.');
  const channels=s(f+2),rate=u(f+4),stride=s(f+12),bits=s(f+14),bytes=bits/8;
  let type=s(f);if(type===65534&&fmt>=40)type=s(f+24);
  if(channels<1||channels>2||rate<8000||rate>192000||stride!==bytes*channels)fail('Pilih WAV mono atau stereo 8–192 kHz.');
  if(!(type===1&&[8,16,24,32].includes(bits)||type===3&&[32,64].includes(bits)))fail('Gunakan WAV PCM 8/16/24/32 bit atau float 32/64 bit.');
  const frames=Math.floor(len/stride),duration=Math.round(1000*frames/rate);
  if(duration<80||duration>1800000)fail('Durasi WAV harus 0,08 detik hingga 30 menit.');
  const m=Math.ceil(frames*12000/rate),L=new Float32Array(m),R=new Float32Array(m),wave=new Float32Array(Math.ceil(duration/2)+1);
  const sample=type===3?(bytes===4?i=>v.getFloat32(i,true):i=>v.getFloat64(i,true)):bytes===2?i=>v.getInt16(i,true)/32768:bytes===3?i=>((v.getUint16(i,true)|(v.getInt8(i+2)<<16))/8388608):bytes===4?i=>v.getInt32(i,true)/2147483648:i=>(v.getUint8(i)-128)/128;
  let max=0,k=0,top=0;
  for(let i=0;i<m;i++){
   const last=Math.min(frames,Math.floor((i+1)*rate/12000)),a=k;
   let l=0,r=0,pk=0;
   for(;k<last;k++){
    const ptr=off+k*stride,x=sample(ptr),y=channels===1?x:sample(ptr+bytes);
    l+=x;r+=y;pk=Math.max(pk,Math.abs(x),Math.abs(y));
   }
   if(!Number.isFinite(pk))fail('Sampel WAV tidak valid.');
   if(last===a){L[i]=i?L[i-1]:0;R[i]=i?R[i-1]:0}
   else{L[i]=l/(last-a);R[i]=r/(last-a)}
   top=Math.max(top,pk);max=Math.max(pk,max);
   if(i%24===23||i===m-1){wave[Math.floor(i/24)]=top;top=0}
   if(!(i%262144))progress(.08*i/m);
  }
  const gain=1/Math.max(max,.0001);
  for(let i=0;i<m;i++){L[i]*=gain;R[i]*=gain}
  for(let i=0;i<wave.length;i++)wave[i]*=gain;
  return {info:{channels,frames,duration,rate,bits,encoding:type===1?'PCM':'float'},L,R,wave}
 }
 // Pack both stereo channels in one complex FFT to avoid phase cancellation.
 function fft(n){
  const arr=()=>new Float32Array(n),re=arr(),im=arr(),rev=new Int32Array(n),w=arr(),cos=arr(),sin=arr(),m=arr();
  for(let i=0;i<n;i++){
   rev[i]=(rev[i>>1]>>1)+(i&1?n/2:0);
   cos[i]=Math.cos(i*2*Math.PI/n);sin[i]=-Math.sin(i*2*Math.PI/n);
   w[i]=(1-cos[i])/n;
  }
  return (a,b,t)=>{
   for(let k=0;k<n;k++){const j=k+t-n/2,r=rev[k];re[r]=(a[j]||0)*w[k];im[r]=(b[j]||0)*w[k]}
   for(let d=1;d<n;d*=2)for(let q=0;q<n;q+=d*2)for(let k=q,h=0;k<q+d;k++,h+=n/(2*d)){
    let j=k+d,x=re[j]*cos[h]-im[j]*sin[h],y=re[j]*sin[h]+im[j]*cos[h];
    re[j]=re[k]-x;im[j]=im[k]-y;re[k]+=x;im[k]+=y;
   }
   for(let k=1;k<n/2;k++)m[k]=Math.sqrt((re[k]**2+im[k]**2+re[n-k]**2+im[n-k]**2)*.5);
   return m;
  }
 }
 const avg=(a,l,r)=>{l=Math.max(0,l);r=Math.min(a.length,r);let v=0;for(let i=l;i<r;i++)v+=a[i];return v/Math.max(1,r-l)};
 const peak=(a,l,r)=>{let v=-200;for(let i=Math.max(0,l);i<Math.min(r,a.length);i++)v=Math.max(a[i],v);return v};
 const med=(a,l,r)=>{const v=a.slice(Math.max(l,0),Math.max(0,r)).sort();return v[v.length>>1]||0};
 const root=32,F=63;
 function scan(src,progress=()=>{}){
  const {L,R}=src,short=fft(256),long=fft(1024),n=Math.ceil(L.length/60),m=Math.ceil(n/2),arr=(k=n)=>new Float32Array(k);
  const flux=arr(),power=arr(),hi=arr(),change=arr(m),pitch=arr(m),scores=arr(m*F),peaks=arr(m*F),old=arr(256),last=arr(512);
  for(let i=0;i<n;i++){
   if(!(i%500))progress(.08+.76*i/n);
   const b=short(L,R,60*i);
   let high=0,energy=0,f=0;
   for(let k=1;k<125;k++){
    const a=b[k],p=Math.log1p(1500*a),h=k+(i%2)*128;
    energy+=a*a;if(k>38)high+=a*a;
    f+=Math.max(0,p-old[h])*(k<7?.65:1);old[h]=p;
   }
   flux[i]=f;power[i]=db(Math.sqrt(energy));hi[i]=db(Math.sqrt(high));
   if(i&1)continue;
   const j=i>>1,at=j*F,c=long(L,R,60*i);
   let dot=0,energy0=0,energy1=0;
   for(let k=4;k<504;k++){
    const val=c[k];dot+=val*last[k];energy0+=val*val;energy1+=last[k]*last[k];last[k]=val;
    if(val<.00055||val<c[k-1]||val<=c[k+1])continue;
    const fine=.5*(c[k-1]-c[k+1])/(c[k-1]-2*val+c[k+1]);
    const note=69+12*Math.log2((k+fine)*12000/(1024*440));
    for(let h=1;h<=9;h++){
     const pos=note-root-12*Math.log2(h),nearest=Math.round(pos);
     if(nearest<0)break;if(nearest>=F)continue;
     const part=Math.sqrt(val)*(1-.64*Math.abs(pos-nearest));
     scores[at+nearest]+=part*(h===1?1.2:(h%2?1.14:.86)/Math.sqrt(h));
     if(h===1)peaks[at+nearest]+=part;
    }
   }
   change[j]=1-dot/(1e-9+Math.sqrt(energy0*energy1));
   let best=0;
   for(let k=0;k<F;k++){
    const p=at+k;scores[p]*=.64+.36*Math.min(1,4*peaks[p]/(.00001+scores[p]));
    if(scores[p]>best){pitch[j]=k+root;best=scores[p]}
   }
  }
  return {flux,power,hi,pitch,change,scores,peaks}
 }
 function tempo(flux){
  const n=flux.length,env=new Float32Array(n);
  for(let i=0;i<n;i++)env[i]=Math.max(0,flux[i]-avg(flux,i-12,i+13));
  let lag=100,top=0,off=0;
  for(let l=63;l<=175;l++){
   let s=0;for(let i=l;i<n;i++)s+=env[i]*(env[i-l]+(i>=2*l?.36*env[i-2*l]:0));
   s*=.88+.12*Math.cos((l-100)/60);
   if(s>top){top=s;lag=l}
  }
  let best=0;
  for(let x=0;x<lag;x++){
   let s=0;for(let i=x;i<n;i+=lag)s+=env[i];
   if(s>best){off=x;best=s}
  }
  return {bpm:Math.round(120000/lag)/10,offset:off*5}
 }
 function candidates(a,opts){
  const {flux,power:P,hi,pitch,change}=a,n=flux.length,env=new Float32Array(n);
  const sensitivity=clip((opts.sense??78)/100,0,1),choices=[];
  for(let i=0;i<n;i++)env[i]=.5*flux[i]+.25*((flux[i-1]||0)+(flux[i+1]||0));
  const gate=Math.max(-66,peak(P,0,n)-43);
  let first=P.findIndex(v=>v>gate);if(first<0)return [];
  for(let i=0;i<n-2;i++){
   const e=env[i];if(e<(env[i-1]||0)||e<=env[i+1]||e<.22)continue;
   const j=i>>1,now=avg(P,i+2,i+8);if(now<gate)continue;
   const bg=.5*(med(env,i-20,i-3)+med(env,i+4,i+20))+.19,ratio=e/bg;
   const gain=now-(i>4?avg(P,i-9,i-2):-85);
   const treble=peak(hi,i-2,i+4)-(i>4?med(hi,i-10,i-3):-100);
   const delta=Math.abs(med(pitch,j-6,j-1)-med(pitch,j+2,j+7)),novelty=peak(change,j-2,j+3);
   // Reject pitch modulation with no fresh high-band attack or increase in energy.
   if(i>5&&gain<1&&peak(hi,i-2,i+4)<now-51&&novelty<.25)continue;
   if(i>5&&Math.abs(gain)<.42&&delta<1.6&&novelty<.055&&treble<2.8&&ratio<4.2)continue;
   const rehit=gain>2.1||treble>4.25&&ratio>1.65;
   const score=Math.log2(1+ratio)+clip((e-bg)/12,0,.8)+clip(gain/9,-.16,.64)+clip(treble/14,-.12,.6)+clip(novelty*.83,0,.46);
   const bend=delta<1.75&&!rehit&&novelty<.27;
   if(bend&&ratio<3.3-sensitivity&&gain<1.8)continue;
   if(ratio<1.26&&gain<3.9&&treble<7)continue;
   if(score<(2.96-1.48*sensitivity)+(bend?.29:0)-(delta>=2&&gain>-.15?.12:0))continue;
   choices.push({i,s:score,f:e});
  }
  if(!choices.some(c=>Math.abs(c.i-first)<10))choices.push({i:first,s:2.5,f:env[first]});
  choices.sort((a,b)=>b.s-a.s||b.f-a.f);
  const used=new Uint8Array(n),kept=[],gap=Math.max(11,Math.round((opts.minGap||65)/5));
  for(const item of choices){
   const i=item.i;if(used[i])continue;
   used.fill(1,Math.max(0,i-gap+1),Math.min(n,i+gap));kept.push(item);
  }
  return kept.sort((a,b)=>a.i-b.i)
 }
 function events(a,src,opts){
  const attacks=candidates(a,opts),{pitch,peaks,scores,power}=a,rows=[];
  const tmp=new Float32Array(F),fund=new Float32Array(F),prior=new Float32Array(F);
  for(let z=0;z<attacks.length;z++){
   const x=attacks[z],start=Math.max(0,x.i*5-2),j=Math.floor(x.i/2);
   const next=z+1<attacks.length?attacks[z+1].i*5-2:src.info.duration;
   if(next-start<12)continue;
   const endFrame=Math.min(pitch.length,Math.floor(next/10)),lo=Math.min(endFrame-1,j+2),stop=Math.min(endFrame,j+12);
   if(stop<=lo||lo<0)continue;
   tmp.fill(0);fund.fill(0);prior.fill(0);
   for(let k=0;k<F;k++){
    for(let b=lo;b<stop;b++){tmp[k]+=scores[b*F+k];fund[k]+=peaks[b*F+k]}
    for(let b=Math.max(0,j-6);b<j-1;b++)prior[k]+=peaks[b*F+k]*(stop-lo)/5;
   }
   const top=Math.max(...tmp)+1e-8,base=Math.max(...fund)+1e-8;
   let key=0,high=-1;
   const useful=[];
   for(let k=0;k<F;k++){
    const fresh=Math.max(0,fund[k]-prior[k]);
    const v=.71*tmp[k]/top+.16*fund[k]/base+.21*fresh/base;
    if(v>high){high=v;key=k}
    if(fund[k]>.112*base&&tmp[k]>.19*top&&fund[k]>=(fund[k-1]||0)&&fund[k]>(fund[k+1]||0))useful.push(k);
   }
   let best=0,low=key,up=-1;
   if(opts.chords!==false)for(const r of useful)for(const t of useful){
    const d=t-r;if(![3,4,5,7,8,9,10,14].includes(d)||r>38)continue;
    if(useful.some(k=>k<r-5&&tmp[k]>.46*top&&[r,t].every(x=>{let h=Math.pow(2,(x-k)/12);return Math.abs(h-Math.round(h))<.025*h})))continue;
    let overlap=0;
    for(let b=lo;b<stop;b++)if(Math.min(peaks[b*F+r],peaks[b*F+t])>.103*base/(stop-lo))overlap++;
    if(overlap<(stop-lo)*.52)continue;
    const strength=(.54*Math.min(fund[r],fund[t])/base+.46*Math.min(tmp[r],tmp[t])/top)*(.58+.42*overlap/(stop-lo))*(d===5||d===7?1.07:1);
    const balance=Math.min(fund[r]/(1e-7+prior[r]),fund[t]/(1e-7+prior[t]));
    const p=strength*(.65+.35*Math.min(1,balance))*(key>t+1?.69:1);
    if(p>best){best=p;low=r;up=t}
   }
   if(best<(.49-(opts.pair??48)*.0026)+(key>=29?.13:0)){up=-1;low=key}
   const pitch1=low+root,pitch2=up<0?0:up+root;
   const cutoff=Math.max(-65,avg(power,x.i+3,x.i+16)-16);
   let last=stop,quiet=0,good=0;
   const minHold=opts.hold??320;
   if(next-start>=minHold){
    for(let b=stop;b<endFrame;b++){
     const mot=Math.abs(pitch[b]-pitch[Math.max(0,b-1)])<=2&&Math.abs(pitch[b]-pitch1)<5;
     const support=k=>Math.max(scores[b*F+k],k>0?scores[b*F+k-1]*.84:0,k+1<F?scores[b*F+k+1]*.84:0)>.22*tmp[k]/(stop-lo);
     const alive=power[b*2]>cutoff&&(support(low)||up<0&&mot)&&(up<0||support(up));
     if(alive){last=b+1;quiet=0;good++}else if(++quiet>5)break;
    }
   }
   const release=Math.min(last*10,next-(z+1<attacks.length?38:0));
   const end=release-start>=minHold&&good>=(last-stop)*.69?release:0;
   rows.push({t:start,end,key:pitch1,upper:pitch2,confidence:Math.round(clip((x.s-1.85)*.38,.04,1)*100)});
  }
  return rows;
 }
 function map(rows){
  let prev=[0,0,0,0,0],links=[];
  for(let i=0;i<rows.length;i++){
   let r=rows[i],p=rows[i-1],local=rows.slice(Math.max(0,i-12),i+13).map(x=>x.key).sort((a,b)=>a-b);
   const low=local[0],high=local[local.length-1],target=low===high?2:4*(r.key-low)/(high-low);
   const branch=[],cost=[];
   for(let a=0;a<5;a++){
    let best=Infinity,source=0;
    for(let b=0;b<5;b++){
     const move=a-b,step=i?r.key-p.key:0,dist=Math.abs(move),near=i&&r.t-p.t<430;
     const c=prev[b]+(i&&step===0&&move?90:0)+(step&&move===0?36:0)+(step*move<0?(near?14:4):0)
      +.6*(dist-Math.min(4,.7+.24*Math.abs(step)))**2+(dist===4&&near?1.8:0);
     if(c<best){best=c;source=b}
    }
    cost.push(best+.57*Math.abs(a-target));branch.push(source)
   }
   prev=cost;links.push(branch)
  }
  let k=prev.indexOf(Math.min(...prev));
  for(let i=rows.length-1;i>=0;i--){rows[i].lane=k;k=links[i][k]}
  for(let i=0;i<rows.length;i++){
   let r=rows[i],p=rows[i-1];
   r.lanes=[r.lane];
   if(r.upper){
    const gap=r.upper-r.key<=5?1:r.upper-r.key<10?2:3;
    const opt=[0,1,2,3,4].filter(a=>a!==r.lane);
    const cost=a=>Math.abs(Math.abs(a-r.lane)-gap)*4+(a<r.lane?.6:0)
     +(p&&p.lanes.length===2&&p.key!==r.key&&p.lanes.includes(a)&&p.lanes.includes(r.lane)?7:0);
    opt.sort((a,b)=>cost(a)-cost(b));
    r.lanes.push(p&&p.key===r.key&&p.upper===r.upper&&r.lane===p.lane?p.lanes[1]:opt[0]);
   }
  }
  return rows;
 }
 function analyse(buffer,opts={},progress=()=>{}){
  const src=read(buffer,progress);if(opts.waveOnly)return {wave:src.wave,info:src.info};
  const a=scan(src,progress);progress(.85);
  const bpm=tempo(a.flux);progress(.90);
  const notes=map(events(a,src,opts));progress(1);
  return {wave:src.wave,info:src.info,notes,...bpm};
 }
 return {read,analyse,map,scan,candidates,events};
}
if(typeof module!=='undefined')module.exports=voltDSP;
