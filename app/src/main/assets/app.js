'use strict';
const $=id=>document.getElementById(id),{clamp}=Chart;
const colors=['#47e59e','#ff626f','#ffdd55','#549dff','#ff9a39'];
const lanes=['Hijau','Merah','Kuning','Biru','Oranye'];
const mm=(t,ms=true)=>{t=Math.max(0,Math.round(t));return String(Math.floor(t/60000)).padStart(2,'0')+':'+String(Math.floor(t/1000)%60).padStart(2,'0')+(ms?'.'+String(t%1000).padStart(3,'0'):'')};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const button=(act,text,cls='',pic='',aria='')=>`<button data-act="${act}" class="${cls}" ${aria?'aria-label="'+esc(aria)+'"':''}>${pic?icon(pic):''}${text}</button>`;
const dual=(a,b)=>'<div class="split btns">'+a+b+'</div>';
const opt=(act,pic,name)=>button(act,name,'',pic);
let project=null,uid='',wave=null,pos=0,mode='move',selected=-1,zoom=.21,snap=0,loopA=null,loopB=null;
let past=[],future=[],toastTimer,saver,saveOK=true,job=null,linkOnly=false,editing=null,removeId,cacheToken=0;
let config={sense:74,pair:39,hold:320,minGap:65,chords:true};
const row=()=>project&&project.notes[selected];
function toast(text,ms=2750){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,ms)}
function title(){document.title='OpenRhythm / '+(!$('overlay').hidden?'Dialog':!$('busy').hidden?'Proses':project?'Editor':'Home')}
function sheet(name,html){
 pause();$('toast').hidden=true;$('overlay').hidden=false;
 $('sheet').innerHTML='<header><h2>'+esc(name)+'</h2>'+button('close','','circle','close','Tutup')+'</header>'+html;
 $('sheet').scrollTop=0;title()
}
function closeSheet(){$('overlay').hidden=true;$('sheet').innerHTML='';title()}
function renderRecent(){
 const all=Vault.list();
 $('recentList').innerHTML=all.length?all.map(r=>`<div class="recent"><button data-act="load" data-id="${r.id}">${icon('music')}<span>${esc(r.chart.title)}<small>${mm(r.chart.durationMs,false)} · ${r.chart.chart.length} not · ${new Date(r.changed).toLocaleDateString('id-ID',{day:'numeric',month:'short'})}</small></span></button><button data-act="remove" data-id="${r.id}" aria-label="Hapus proyek">${icon('delete')}</button></div>`).join(''):
 '<div class="empty">'+icon('clock')+'Proyek yang kamu buat akan tersimpan otomatis di perangkat ini.</div>';
}
function info(){
 if(!project)return;
 $('trackTitle').textContent=project.title;
 $('trackInfo').textContent=project.notes.length+' ketuk · '+(!saveOK?'Ekspor dulu':saver?'Menyimpan…':'Tersimpan');
 $('performance').textContent=project.bpm+' BPM';
}
function flush(){
 clearTimeout(saver);saver=null;if(!project)return true;
 saveOK=Vault.save(uid,project,pos);info();if(!saveOK)toast('Penyimpanan penuh. Ekspor JSON sebelum keluar.',4500);
 return saveOK
}
function queueSave(){clearTimeout(saver);saver=setTimeout(flush,320);info()}
function home(force=false){
 pause();if(!flush()&&!force){sheet('Belum tersimpan','<p>Ekspor chart agar perubahan tetap aman.</p>'+dual(button('discard','Keluar','danger'),button('export','Ekspor JSON','gold')));return}
 cacheToken++;closeSheet();Player.destroy();project=wave=null;past=[];future=[];selected=-1;editing=null;
 $('editor').hidden=true;$('home').hidden=false;renderRecent();title();
}
function newId(){return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)}
function show(p,id='',time=0,blob=null,peaks=null){
 Chart.check(p.notes,p.duration);
 closeSheet();Player.destroy();cacheToken++;uid=id||newId();project=p;wave=peaks;past=[];future=[];
 pos=clamp(time,0,p.duration);mode='move';selected=-1;zoom=.21;snap=0;loopA=loopB=null;
 $('home').hidden=true;$('editor').hidden=false;$('duration').textContent=mm(project.duration,false);
 Player.changeRate(1);if(blob)Player.attach(blob);
 flush();title();refresh();resizeBoard();
}
async function reopen(p,id='',time=0){
 show(p,id,time);
 const key=cacheToken;
 try{
  const last=await Vault.audio('get');
  if(key!==cacheToken)return;
  if(last&&last.sha&&last.sha===p.audio.sha256&&last.duration===p.duration){
   wave=last.wave;Player.attach(last.file);refresh();return
  }
 }catch(_){}
 if(key===cacheToken)toast('Chart terbuka. Tautkan WAV aslinya untuk memutar audio.')
}
function cancelJob(){if(job){job.aborted=true;job.cancel?.();job=null}$('busy').hidden=true;title()}
async function processFile(file,kind='new'){
 if(!file||job)return;
 pause();closeSheet();const token=job={};
 $('busy').hidden=false;title();$('job').textContent=kind==='link'?'Mencocokkan WAV':'Menganalisis gitar';
 $('jobName').textContent=file.name||project?.audio.name;
 const progress=x=>{$('meter').value=x;$('percentage').textContent=x+'%'};
 progress(0);
 try{
  if(file.size>256*1024*1024)throw Error('Ukuran WAV maksimal 256 MB. Coba PCM 16-bit mono.');
  const buffer=await file.arrayBuffer();if(token.aborted)return;
  const blob=kind==='rescan'?file:new Blob([buffer],{type:'audio/wav'});
  const result=await analyseAsync(buffer,{...config,waveOnly:kind==='link'},progress,[],token,blob);
  if(token.aborted)return;
  const {info:i,notes,sha}=result,duration=i.duration;
  const audio={sha256:sha,name:file.name||project?.audio.name||'Gitar.wav',size:file.size,rate:i.rate,channels:i.channels,bits:i.bits,frames:i.frames};
  if(kind==='link'){
   const a=project.audio;
   if(duration!==project.duration||(a.sha256&&sha&&a.sha256!==sha)||(a.frames&&a.frames!==i.frames)||(a.rate&&a.rate!==i.rate))throw Error('WAV berbeda. Pilih file asli '+a.name+'.');
   if(!sha&&a.sha256)throw Error('Identitas WAV tidak bisa diverifikasi pada perangkat ini.');
   project={...project,audio};wave=result.wave;cacheToken++;Player.attach(blob);flush();refresh();toast('WAV tertaut. Semua edit dipertahankan.')
  }else if(kind==='rescan'){
   commit({...project,notes,bpm:result.bpm,offset:result.offset,source:'analysis'},-1);
   toast('Pindai selesai · '+notes.length+' ketukan. Undo untuk kembali.')
  }else{
   let p={audio,duration,songId:null,title:audio.name.replace(/\.wav$/i,'').slice(0,90)||'Gitar',
    bpm:result.bpm,offset:result.offset,notes,source:'analysis'};
   show(p,'',0,blob,result.wave);
   if(!notes.length)toast('Tidak ada petikan terdeteksi. Coba naikkan kepekaan atau tambahkan not.')
   else toast('Terdeteksi '+notes.length+' ketukan. Periksa sambil diputar.')
  }
  if(kind!=='rescan'&&sha)Vault.audio('set',{file:blob,wave:result.wave,sha,duration}).catch(()=>toast('Chart disimpan. Tautkan lagi WAV saat membuka ulang.'));
 }catch(e){if(!token.aborted)toast(e.message||'File tidak terbaca.',4600)}
 finally{if(job===token){job=null;$('busy').hidden=true;title()}}
}
function pick(id){const el=$(id);el.value='';el.click()}
$('wav').onchange=e=>processFile(e.target.files[0],linkOnly?'link':'new');
$('json').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{if(f.size>6291456)throw Error('Ukuran chart maksimal 6 MB.');await reopen(Chart.parse(JSON.parse(await f.text())))}
 catch(e){toast(e instanceof SyntaxError?'File JSON rusak atau tidak sesuai.':e.message)}
};
function exportChart(){
 pause();flush();closeSheet();
 const name=(project.title.replace(/[^\p{L}\p{N}_. -]/gu,'_').replace(/^\.+/,'').trim().slice(0,64)||'Gitar')+'.gv.json';
 const json=JSON.stringify(Chart.out(project));
 if(location.search==='?android'){
  function ack(cmd,data){if(prompt(cmd,data)!=='OK')throw Error('Ekspor tidak diterima oleh Android.')}
  ack('VN_START',name);
  for(let i=0;i<json.length;){let j=Math.min(i+12000,json.length);if(/[\uD800-\uDBFF]/.test(json[j-1]))j--;ack('VN_DATA',json.slice(i,j));i=j}
  ack('VN_SAVE','');
 }else{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
 }
}
window.rvExported=value=>toast(value?'Chart tersimpan. Simpan file .gv.json.':value===null?'Ekspor dibatalkan.':'Ekspor gagal. Coba lokasi penyimpanan lain.');
window.rvPause=()=>{pause();flush()};
window.rvBack=()=>{if(job)cancelJob();else if(!$('overlay').hidden)closeSheet();else if(project)home()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)window.rvPause()});
function commit(p,index){
 Chart.check(p.notes,p.duration);past.push({project,selected});if(past.length>60)past.shift();
 future=[];project=p;selected=index;queueSave();refresh()
}
function undo(src,dst){
 if(!src.length)return;dst.push({project,selected});const prior=src.pop();
 project=prior.project;selected=prior.selected;queueSave();refresh()
}
function modify(n,old=-1,merge=false){
 const {notes,index}=Chart.transact(project,n,old,merge);commit({...project,notes},index);
 if(n.end&&n.end!==notes[index].end&&!merge)toast('Ekor disesuaikan dengan batas not berikutnya.');
 return index
}
function removeNote(i,lane){
 const r=project.notes[i];if(!r)return;
 if(lane!=null&&r.lanes.length===2){modify({...r,lanes:r.lanes.filter(v=>v!==lane)},i);return}
 const notes=project.notes.slice();notes.splice(i,1);commit({...project,notes},-1)
}
function shift(delta){
 const r=row();if(!r)return;
 const idx=modify({...r,t:r.t+delta,end:r.end?r.end+delta:0},selected);
 if(!Player.playing())seek(project.notes[idx].t)
}
function markers(){
 const b=$('loop');b.classList.toggle('active',loopA!=null);
 b.querySelector('span').textContent=loopB!=null?'Hapus':loopA!=null?'Set B':'A–B'
}
function setLoop(){
 if(loopB!=null){loopA=loopB=null;toast('Pengulangan mati')}
 else if(loopA==null){loopA=pos;toast('Titik A ditandai. Pilih waktu lain, lalu Set B.')}
 else{
  if(Math.abs(pos-loopA)<160)throw Error('Beri jarak minimal 160 ms.');
  loopB=Math.max(loopA,pos);loopA=Math.min(loopA,pos);seek(loopA);toast('Mengulang '+mm(loopA)+' – '+mm(loopB))
 }
 markers();draw()
}
function seek(t){
 pos=clamp(Math.round(t),0,project.duration);
 Player.jump(pos);draw()
}
function navigate(direction){
 const rows=project.notes;if(!rows.length)return;
 selected=clamp(direction===1?Chart.locate(rows,pos+2):Chart.locate(rows,pos-1)-1,0,rows.length-1);
 seek(row().t);refresh()
}
let frame=0;
function tick(){
 frame=0;if(!project||!Player.playing())return;
 pos=clamp(Player.time(),0,project.duration);
 if(loopB!==null&&pos>=loopB){pos=loopA;Player.jump(pos)}
 draw();frame=requestAnimationFrame(tick)
}
function pause(){
 if(!project)return;
 if(Player.playing()){pos=clamp(Player.time(),0,project.duration);Player.pause()}
 cancelAnimationFrame(frame);frame=0;renderPlay();draw()
}
function renderPlay(){
 $('play').innerHTML=icon(Player.playing()?'pause':'play');
 $('play').setAttribute('aria-label',Player.playing()?'Jeda':'Putar')
}
async function toggle(){
 if(!Player.file()){linkOnly=true;pick('wav');return}
 if(!Player.ready()){toast('WAV belum siap.');return}
 if(Player.playing()){pause();return}
 if(loopB!=null&&(pos<loopA||pos>=loopB))seek(loopA);
 else if(pos>=project.duration-4)seek(0);
 try{const play=Player.play();renderPlay();await play;if(!frame)tick()}
 catch(e){renderPlay();if(e.name!=='AbortError')toast('Audio tidak bisa diputar. Tautkan ulang WAV.')}
}
function audioEnded(){cancelAnimationFrame(frame);frame=0;if(loopB!=null){seek(loopA);toggle()}else{pos=project.duration;refresh()}}
function quant(t){
 const tick=snap?240000/(project.bpm*snap):1;
 const x=snap?project.offset+Math.round((t-project.offset)/tick)*tick:t;
 return clamp(Math.round(x),0,project.duration-1)
}
function refresh(){
 if(!project)return;
 info();renderPlay();markers();$('missing').hidden=!!Player.file();
 $('undo').disabled=!past.length;$('redo').disabled=!future.length;
 $('rate').textContent=Player.speed()+'×';$('snap').classList.toggle('active',!!snap);
 $('snap').querySelector('span').textContent=snap?'1/'+snap:'Bebas';
 document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',mode===b.dataset.mode));
 const n=row();
 if(n&&mode!=='rec'){
  const dots='<span class="dots">'+n.lanes.map(l=>'<i style="background:'+colors[l]+'"></i>').join('')+'</span>';
  $('inspect').innerHTML=button('locate',dots+mm(n.t),'noteInfo','','Ke not terpilih')+button('back10','−10','','','Mundur 10 milidetik')+button('plus10','+10','','','Maju 10 milidetik')+button('edit','Edit','action','edit')+button('delete','','danger','delete','Hapus not');
 }else{
  const hint={move:'Geser not untuk mengatur waktu atau jalur. Ketuk not untuk mengedit.',add:'Ketuk jalur untuk menambah not. Tarik ke kanan untuk hold.',erase:'Ketuk not yang mau dihapus. Undo bisa membatalkan.',rec:'Putar WAV, lalu ketuk atau tahan jalur sesuai petikan. Dua jari untuk akor.'};
  $('inspect').innerHTML='<span class="hint">'+hint[mode]+'</span>'+button('new','Not','action','add');
 }
 draw();
}
function num(id){const el=$(id);if(!el.value.trim()||!Number.isFinite(+el.value))throw Error('Isi angka yang valid.');return +el.value}
function input(id,label,value,step=1){return `<div><label for="${id}">${label}</label><input id="${id}" type="number" step="${step}" inputmode="decimal" value="${value}"></div>`}
function editSheet(newNote){
 const n=!newNote&&row()?Chart.clone(row()):{t:quant(pos),end:0,lanes:[2]};
 editing={index:newNote?-1:selected,n};
 sheet(newNote?'Tambah not':'Edit not',`<div class="split">${input('at','Waktu (detik)',(n.t/1000).toFixed(3),.001)}${input('length','Hold (ms)',n.end?n.end-n.t:0)}</div>
 <label>Pilih satu jalur atau dua untuk akor</label><div class="split lanes">${colors.map((c,i)=>`<button style="--t:${c}" class="${n.lanes.includes(i)?'on':''}" data-lane="${i}" aria-label="${lanes[i]}">${i+1}</button>`).join('')}</div>
 <p>Isi 0 untuk tap. Hold minimal 80 ms.</p>
 <div class="split">${button('tap','Tap','slate')}${button('hold','Hold ½ dtk','slate')}${button('here','Ke garis','slate')}</div>`+dual(button('close','Batal','slate'),button('apply','Simpan','gold','check')))
}
function applyEdit(){
 const n=editing.n,t=Math.round(num('at')*1000),d=Math.round(num('length'));
 if(d<0||(d>0&&d<80))throw Error('Isi 0 atau minimal 80 ms.');
 if(!n.lanes.length)throw Error('Pilih jalur not.');
 if(t<0||t>=project.duration)throw Error('Waktu di luar durasi lagu.');
 if(t+d>project.duration)throw Error('Waktu melewati akhir lagu.');
 modify({...n,t,end:d?t+d:0},editing.index,editing.index<0);
 closeSheet();seek(row().t)
}
function projectSheet(){
 const a=project.audio,notes=project.notes;
 sheet('Proyek gitar',`<p>${esc(a.name)} · ${a.rate/1000} kHz<br>${notes.length} ketukan · ${notes.filter(r=>r.end).length} hold · ${notes.filter(r=>r.lanes.length===2).length} akor</p>
 <label for="name">Judul lagu</label><input id="name" maxlength="90" value="${esc(project.title)}">
 <div class="split">${input('bpm','Tempo (BPM)',project.bpm,.1)}${input('offset','Awal grid (ms)',project.offset)}</div>`+
 dual(button('close','Batal','slate'),button('set','Simpan','gold'))+
 '<div class="options">'+opt('scan','sliders','Pindai ulang WAV')+
 opt('link','link','Tautkan WAV asli')+(loopB==null?'':opt('clearLoop','erase','Kosongkan bagian A–B'))+opt('clear','erase','Kosongkan chart')+opt('help','help','Panduan editor')+'</div>')
}
function range(id,label,x,min,max,step=1,unit=''){
 return `<label for="${id}">${label}<output class="tick" id="${id}Val">${x}${unit}</output></label><input id="${id}" type="range" value="${x}" data-unit="${unit}" min="${min}" max="${max}" step="${step}">`
}
function scanSheet(){
 if(!Player.file()){closeSheet();linkOnly=true;pick('wav');return}
 sheet('Pindai ulang WAV','<p>Pemindaian mengganti isi chart. Gunakan Undo untuk kembali sebelum menutup proyek.</p>'+
 range('sense','Kepekaan petikan',config.sense,0,100)+range('pair','Kepekaan akor · 0 untuk solo',config.pair,0,100)+
 range('holdMs','Durasi minimum hold',config.hold,150,950,10,' ms')+range('minGap','Jarak minimum petikan',config.minGap,55,220,5,' ms')+
 dual(button('close','Batal','slate'),button('rescan','Pindai','gold','wave')))
}
function help(){
 sheet('Cara edit chart',`<div class="tips"><div><b>Buka WAV gitar</b> untuk menganalisis satu stem gitar.</div>
 <div><b>Putar dan dengarkan.</b> Ketuk gelombang di atas untuk lompat. Geser gelombang detail untuk mencari bagian tertentu. Tekan 1× untuk memperlambat. Tandai A lalu B untuk mengulang.</div>
 <div><b>Geser</b> not ke kanan atau kiri untuk mengubah waktu, ke atas atau bawah untuk pindah jalur. Tarik ujung hold untuk mengubah panjangnya. Ketuk not lalu Edit untuk angka persis. −10 dan +10 menggeser 10 ms.</div>
 <div><b>Tambah</b> dengan mengetuk jalur. Tarik ke kanan untuk hold. Untuk akor, pilih dua warna di Edit atau tambahkan di jalur kedua pada waktu yang sama. Hapus menghilangkan satu warna.</div>
 <div><b>Rekam</b> mengikuti waktu audio. Saat WAV diputar, ketuk atau tahan jalur. Dua ketukan berbeda dalam 50 ms menjadi akor. Lewat menu proyek, kosongkan bagian A–B untuk merekam ulang potongan lagu atau kosongkan chart untuk mulai dari nol.</div>
 <div><b>Bebas</b> berarti waktu presisi. Ketuk untuk mengunci edit ke ketukan. Atur BPM dan awal grid lewat judul proyek. Estimasi otomatis bisa keliru, terutama saat distorsi, bend, dan petikan rapat.</div>
 <div><b>Ekspor</b> menyimpan chart Expert lima jalur ke .gv.json. Simpan WAV asli untuk menautkan kembali audio. Aplikasi menyimpan salinan WAV terakhir jika ruang cukup.</div></div>`+button('close','Mengerti','big gold'))
}
function clearLoopSheet(){
 if(loopB===null)return;
 const count=project.notes.filter(r=>r.t>=loopA&&r.t<loopB).length;
 sheet('Kosongkan bagian A–B?', '<p>Hapus '+count+' ketukan dari '+mm(loopA)+' sampai '+mm(loopB)+' agar kamu bisa merekam ulang petikan di bagian ini. Not di luar rentang tetap ada.</p>'+dual(button('close','Batal','slate'),button('emptyLoop','Hapus bagian','danger slate')))
}
function clearSheet(){sheet('Kosongkan chart?','<p>Semua not akan dihapus. WAV tetap terpasang. Undo tersedia selama proyek terbuka.</p>'+dual(button('close','Batal','slate'),button('empty','Kosongkan','danger slate')))}
const actions={
 help,home:()=>home(),discard:()=>home(true),cancel:cancelJob,close:closeSheet,
 open:()=>{linkOnly=false;pick('wav')},import:()=>pick('json'),link:()=>{closeSheet();linkOnly=true;pick('wav')},
 load:b=>{const r=Vault.get(b.dataset.id);return reopen(Chart.parse(r.chart),r.id,r.time)},
 remove:b=>{removeId=b.dataset.id;sheet('Hapus proyek?','<p>'+esc(Vault.get(removeId).chart.title)+' akan dihapus dari aplikasi. WAV asli dan hasil ekspor tetap ada.</p>'+dual(button('close','Batal','slate'),button('confirm','Hapus','slate danger')))},
 confirm:async()=>{closeSheet();const remove=Vault.remove(removeId);renderRecent();await remove},
 export:exportChart,project:projectSheet,scan:scanSheet,clear:clearSheet,
 clearLoop:clearLoopSheet,
 emptyLoop:()=>{if(loopB==null)return;commit({...project,notes:project.notes.filter(r=>r.t<loopA||r.t>=loopB)},-1);mode='rec';closeSheet();seek(loopA);refresh()},
 empty:()=>{commit({...project,notes:[],source:'manual'},-1);closeSheet()},
 set:()=>{const title=$('name').value.trim(),bpm=num('bpm'),offset=Math.round(num('offset'));
  if(!title||bpm<30||bpm>300||Math.abs(offset)>project.duration)throw Error('Isi judul, BPM 30–300 dan awal grid dalam durasi WAV.');
  commit({...project,title,bpm,offset},selected);closeSheet()},
 rescan:()=>{config={sense:num('sense'),pair:num('pair'),hold:num('holdMs'),minGap:num('minGap'),chords:num('pair')>0};return processFile(Player.file(),'rescan')},
 undo:()=>undo(past,future),redo:()=>undo(future,past),delete:()=>removeNote(selected),
 back10:()=>shift(-10),plus10:()=>shift(10),locate:()=>seek(row().t),
 edit:()=>editSheet(false),new:()=>editSheet(true),apply:applyEdit,tap:()=>$('length').value=0,hold:()=>$('length').value=500,here:()=>$('at').value=(pos/1000).toFixed(3),
 snap:()=>{const options=[0,4,8,16,32];snap=options[(options.indexOf(snap)+1)%options.length];refresh();toast(snap?'Edit dikunci ke grid 1/'+snap:'Waktu bebas')},
 in:()=>{zoom=Math.min(1.8,zoom*1.45);draw()},out:()=>{zoom=Math.max(.035,zoom/1.45);draw()},
 time:()=>sheet('Ke waktu',input('when','Detik dari awal WAV',(pos/1000).toFixed(3),.001)+dual(button('close','Batal','slate'),button('go','Pindah','gold'))),
 go:()=>{seek(num('when')*1000);closeSheet()},
 prev:()=>navigate(-1),next:()=>navigate(1),play:toggle,loop:setLoop,rewind:()=>seek(pos-2000),forward:()=>seek(pos+2000),
 speed:()=>{const speeds=[1,.75,.5,.35,.9,1.25];Player.changeRate(speeds[(speeds.indexOf(Player.speed())+1)%speeds.length]);refresh()}
};
document.addEventListener('input',e=>{if(e.target.type==='range')$(e.target.id+'Val').textContent=e.target.value+e.target.dataset.unit});
document.addEventListener('click',async e=>{
 if(e.target===$('overlay')){closeSheet();return}
 const b=e.target.closest('button');if(!b||b.disabled)return;
 try{
  if(b.dataset.mode){mode=b.dataset.mode;selected=-1;refresh();return}
  if(b.dataset.lane!=null){
   const l=Number(b.dataset.lane),a=editing.n.lanes;
   if(a.includes(l))a.splice(a.indexOf(l),1);
   else if(a.length<2)a.push(l);
   else throw Error('Matikan satu warna dulu. Maksimal dua jalur.');
   b.classList.toggle('on',a.includes(l));return
  }
  if(b.dataset.act)await actions[b.dataset.act](b)
 }catch(err){toast(err.message||'Perubahan gagal.')}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){window.rvBack();return}
 if(!project||job||!$('overlay').hidden||e.target.tagName==='INPUT')return;
 const key=e.key.toLowerCase();if(key===' '){e.preventDefault();toggle()}
 if((e.ctrlKey||e.metaKey)&&key==='z'){e.preventDefault();if(e.shiftKey)actions.redo();else actions.undo()}
 if(key==='delete'&&row())actions.delete();if(key==='arrowright'||key==='arrowleft')navigate(key==='arrowright'?1:-1)
});
renderRecent();
