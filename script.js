(function(){
const CATS=[['all','All Photos ♡'],['pretty','Pretty Moments 🌷'],['random','Random Photos 🎀'],['fav','Favorite Pictures 💗'],['memories','Little Memories 🧸']];
const MIN_SLOTS=30;
const $=s=>document.querySelector(s);
let photos=[],videos=[],cat='all',view=[],lbIdx=0,editId=null,pending=[],videoPending=[],edFile=null,useMem=false,db=null;

/* storage: IndexedDB with in-memory fallback */
function openDB(){return new Promise(res=>{try{const r=indexedDB.open('rish-gallery',3);r.onupgradeneeded=()=>{const d=r.result;['photos','tracks','meta','videos'].forEach(n=>{if(!d.objectStoreNames.contains(n))d.createObjectStore(n,{keyPath:n==='meta'?'k':'id'})})};r.onsuccess=()=>{db=r.result;res()};r.onerror=()=>{useMem=true;res()}}catch(e){useMem=true;res()}})}
function tx(mode,fn){return new Promise((res,rej)=>{const t=db.transaction('photos',mode);const o=fn(t.objectStore('photos'));t.oncomplete=()=>res(o&&o.result);t.onerror=()=>rej(t.error)})}
const dbAll=()=>useMem?Promise.resolve(photos.map(p=>p)):tx('readonly',s=>s.getAll());
const dbPut=p=>useMem?Promise.resolve():tx('readwrite',s=>s.put(p)).catch(()=>{});
const dbDel=id=>useMem?Promise.resolve():tx('readwrite',s=>s.delete(id)).catch(()=>{});

function esc(t){const d=document.createElement('div');d.textContent=t||'';return d.innerHTML}
function escAttr(t){return esc(t).replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
function fmt(d){if(!d)return '';const x=new Date(d+'T00:00:00');return isNaN(x)?'':x.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}
function mkUrl(p){if(p.url)URL.revokeObjectURL(p.url);p.url=URL.createObjectURL(p.blob)}
function catName(id){return (CATS.find(c=>c[0]===id)||[])[1]||''}

/* built-in pictures & videos (listed in gallery-data.js) */
let ovs={};
const G=window.GALLERY||{photos:[],videos:[],music:[]};
async function loadBuiltins(){
  try{(await sAll('meta')).forEach(m=>{if(m.k&&m.k.indexOf('ov:')===0)ovs[m.k.slice(3)]=m})}catch(e){}
  try{
    const saved=JSON.parse(localStorage.getItem('rish-gallery-captions')||'{}');
    Object.assign(ovs,saved);
  }catch(e){}
  const bp=G.photos.map((g,i)=>({id:'b'+i,builtin:true,url:g.src,caption:g.caption||'',date:g.date||'',cat:g.cat||'random',created:i-1e6}));
  bp.forEach(p=>{const o=ovs[p.id];if(o&&!o.hidden){p.caption=o.caption||'';p.date=o.date||'';p.cat=o.cat||p.cat}});
  photos=bp.filter(p=>!(ovs[p.id]&&ovs[p.id].hidden)).concat(photos);
}

/* tabs */
function buildTabs(){
  $('#tabs').innerHTML=CATS.map(c=>`<button class="tab" role="tab" data-c="${c[0]}" aria-selected="${c[0]===cat}">${c[1]}</button>`).join('');
  const opts=CATS.slice(1).map(c=>`<option value="${c[0]}">${c[1]}</option>`).join('');
  $('#ucat').innerHTML=opts;$('#edcat').innerHTML=opts;
}
const menuToggle=$('#menuToggle'),menuContent=$('#galleryMenuContent');
const menuVisible=()=>menuToggle.getClientRects().length>0;
function setMenu(open){menuToggle.setAttribute('aria-expanded',open)}
menuToggle.onclick=()=>setMenu(menuToggle.getAttribute('aria-expanded')==='false');
menuContent.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="#"]');
  if(!link||!menuVisible())return;
  setMenu(false);
  const heading=$(link.hash).querySelector('h2');
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
});
$('#galleryMenu').addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!menuVisible()||menuToggle.getAttribute('aria-expanded')!=='true')return;
  setMenu(false);
  menuToggle.focus();
});
menuToggle.hidden=false;
$('#tabs').onclick=e=>{
  const tab=e.target.closest('.tab');if(!tab)return;
  cat=tab.dataset.c;buildTabs();render();
  if(menuVisible()){setMenu(false);menuToggle.focus()}
  else $('#tabs [aria-selected="true"]').focus({preventScroll:true});
};

/* observer for scroll reveal */
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.08});

function render(){
  view=photos.filter(p=>cat==='all'||p.cat===cat);
  let h=view.map((p,i)=>`<figure class="pol r${i%6}" data-i="${i}" tabindex="0" role="button" aria-label="Open ${esc(p.caption)||'photo'}">
    <div class="ph a${i%3}"><img src="${p.url}" alt="${esc(p.caption)}" loading="lazy"></div>
    <span class="cap">${esc(p.caption)}</span><span class="dt">${fmt(p.date)}</span>
    <button class="ed" data-e="${p.id}" aria-label="Edit photo">✎</button></figure>`).join('');
  const slots=Math.max(cat==='all'?MIN_SLOTS-view.length:6-view.length,1);
  for(let k=0;k<slots;k++){const i=view.length+k;
    h+=`<figure class="pol empty r${i%6}" data-slot="1" tabindex="0" role="button" aria-label="Add a photo"><div class="ph a${i%3}"><div><b>🐰</b><small>add a photo ♡</small></div></div><span class="cap">your caption here</span></figure>`}
  $('#grid').innerHTML=h;
  document.querySelectorAll('.pol').forEach(el=>io.observe(el));
  featured(false);
}
$('#grid').onclick=e=>{
  const ed=e.target.closest('.ed');if(ed){e.stopPropagation();openEdit(ed.dataset.e);return}
  const f=e.target.closest('.pol');if(!f)return;
  if(f.dataset.slot)openUpload();else openLB(+f.dataset.i)};
$('#grid').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList.contains('pol')){e.preventDefault();e.target.click()}};

/* featured */
let fid=null;
const featuredDefaultCaption=$('#fcap').textContent;
function featured(force){
  const f=$('#frame');
  if(!photos.length){$('#fph').innerHTML='<div style="display:grid;place-items:center;height:100%;text-align:center;background:repeating-linear-gradient(135deg,var(--soft) 0 14px,var(--bg2) 14px 28px)"><div><b style="font-size:2.6rem">🐰💗🧸</b><br><small style="font-family:Caveat,cursive;font-size:1.3rem">her favorite photo will appear here</small></div></div>';fid=null;io.observe(f);return}
  let p=photos.find(x=>x.id===fid);
  if(force||!p){const pool=photos.length>1?photos.filter(x=>x.id!==fid):photos;p=pool[Math.floor(Math.random()*pool.length)];fid=p.id}
  $('#fph').innerHTML=`<img src="${p.url}" alt="${esc(p.caption)||'A picture worth keeping'}" style="width:100%;height:100%;object-fit:cover">`;
  $('#fcap').textContent=p.caption||featuredDefaultCaption;
  io.observe(f);
}
$('#shuf').onclick=()=>{featured(true);burst(innerWidth/2,innerHeight/2)};
$('#fph').onclick=()=>{const p=photos.find(x=>x.id===fid);if(!p)return;cat='all';buildTabs();render();openLB(view.indexOf(p))};

/* lightbox */
function openLB(i){lbIdx=i;showLB();const l=$('#lb');l.classList.remove('open');void l.offsetWidth;l.classList.add('open');$('#lbx').focus()}
function showLB(){
  const p=view[lbIdx];if(!p)return closeLB();
  $('#lbimg').src=p.url;$('#lbimg').alt=p.caption||'photo';
  $('#lbcap').textContent=p.caption||'';$('#lbdt').textContent=fmt(p.date);
  $('#lbc').textContent=(lbIdx+1)+' / '+view.length;
  const m=view.length<2;$('#lbp').style.display=$('#lbn').style.display=m?'none':'';
  const im=$('.lbi');im.style.animation='none';void im.offsetWidth;im.style.animation='';
}
function step(d){if(view.length<2)return;lbIdx=(lbIdx+d+view.length)%view.length;showLB()}
function closeLB(){$('#lb').classList.remove('open')}
$('#lbp').onclick=()=>step(-1);$('#lbn').onclick=()=>step(1);$('#lbx').onclick=closeLB;
$('#lb').onclick=e=>{if(e.target.id==='lb')closeLB()};
$('#lbimg').onclick=e=>burst(e.clientX,e.clientY);
$('#lbh').onclick=e=>{const r=e.target.getBoundingClientRect();burst(r.left+r.width/2,r.top)};
$('#lbe').onclick=()=>{const p=view[lbIdx];if(p)openEdit(p.id)};
let tx0=0;$('#lb').addEventListener('touchstart',e=>tx0=e.touches[0].clientX,{passive:true});
$('#lb').addEventListener('touchend',e=>{const d=e.changedTouches[0].clientX-tx0;if(Math.abs(d)>50)step(d>0?-1:1)});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){['#ed','#up'].some(s=>$(s).classList.contains('open')&&($(s).classList.remove('open'),true))||closeLB()}
  if($('#lb').classList.contains('open')&&!$('#ed').classList.contains('open')){if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1)}});

/* hearts */
function burst(x,y){const s=['💗','✨','🌸','♡','💖','✦'];for(let i=0;i<9;i++){const h=document.createElement('span');h.className='heart';h.textContent=s[Math.random()*s.length|0];h.style.left=x+'px';h.style.top=y+'px';h.style.setProperty('--dx',(Math.random()*200-100)+'px');h.style.setProperty('--dy',(-60-Math.random()*130)+'px');$('#hearts').appendChild(h);setTimeout(()=>h.remove(),1200)}}
(function floaters(){const s=['♡','✦','❀','✿','💗','✧','🌸'],box=$('#floaters');for(let i=0;i<20;i++){const e=document.createElement('span');e.textContent=s[i%s.length];e.style.left=Math.random()*100+'%';e.style.fontSize=(12+Math.random()*18)+'px';e.style.animationDuration=(12+Math.random()*14)+'s';e.style.animationDelay=(-Math.random()*20)+'s';box.appendChild(e)}})();

/* upload */
function openUpload(){pending=[];$('#pvs').innerHTML='';$('#file').value='';if(cat!=='all')$('#ucat').value=cat;$('#up').classList.add('open')}
$('#addBtn').onclick=openUpload;
$('#ucancel').onclick=()=>{pending.forEach(p=>URL.revokeObjectURL(p.url));$('#up').classList.remove('open')};
$('#file').onchange=e=>{
  [...e.target.files].filter(f=>/^image\/(jpeg|png|webp)$/.test(f.type)).forEach(f=>pending.push({file:f,url:URL.createObjectURL(f),caption:'',date:''}));
  e.target.value='';drawPending()};
function drawPending(){
  $('#pvs').innerHTML=pending.map((p,i)=>`<div class="pv"><img src="${p.url}" alt="Preview"><div><input class="in-f" data-k="caption" data-i="${i}" maxlength="80" placeholder="caption" value="${esc(p.caption)}"><input class="in-f" type="date" data-k="date" data-i="${i}" value="${p.date}"></div><button class="btn soft" style="padding:4px;box-shadow:none" data-rm="${i}" aria-label="Remove">✕</button></div>`).join('')}
$('#pvs').oninput=e=>{const t=e.target;if(t.dataset.k)pending[t.dataset.i][t.dataset.k]=t.value};
$('#pvs').onclick=e=>{const b=e.target.closest('[data-rm]');if(!b)return;URL.revokeObjectURL(pending[b.dataset.rm].url);pending.splice(b.dataset.rm,1);drawPending()};
$('#usave').onclick=async()=>{
  const c=$('#ucat').value;let n=0;
  for(const p of pending){const o={id:'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),blob:p.file,caption:p.caption,date:p.date,cat:c,created:Date.now()+n++};await dbPut(o);mkUrl(o);photos.push(o)}
  URL.revokeObjectURL&&pending.forEach(p=>URL.revokeObjectURL(p.url));
  pending=[];$('#up').classList.remove('open');if(n&&cat!=='all'&&cat!==c){cat=c;buildTabs()}
  render();if(n)burst(innerWidth/2,innerHeight/3)};

/* edit */
function openEdit(id){
  const p=photos.find(x=>x.id===id);if(!p)return;editId=id;edFile=null;
  $('#edimg').src=p.url;$('#edcap').value=p.caption||'';$('#eddt').value=p.date||'';$('#edcat').value=p.cat;$('#eddel').textContent='Delete';$('#eddel').dataset.sure='';
  document.querySelector('label[for=edfile]').style.display=p.builtin?'none':'';
  $('#ed').classList.add('open')}
$('#edfile').onchange=e=>{const f=e.target.files[0];if(f&&/^image\/(jpeg|png|webp)$/.test(f.type)){edFile=f;$('#edimg').src=URL.createObjectURL(f)}e.target.value=''};
$('#edcancel').onclick=()=>$('#ed').classList.remove('open');
$('#edsave').onclick=async()=>{
  const p=photos.find(x=>x.id===editId);if(!p)return;
  p.caption=$('#edcap').value;p.date=$('#eddt').value;p.cat=$('#edcat').value;
  if(edFile&&!p.builtin){p.blob=edFile;mkUrl(p)}
  if(p.builtin){
    const override={k:'ov:'+p.id,caption:p.caption,date:p.date,cat:p.cat,hidden:false};
    await sPut('meta',override);
    try{
      const saved=JSON.parse(localStorage.getItem('rish-gallery-captions')||'{}');
      saved[p.id]=override;
      localStorage.setItem('rish-gallery-captions',JSON.stringify(saved));
    }catch(e){}
  }else await dbPut({id:p.id,blob:p.blob,caption:p.caption,date:p.date,cat:p.cat,created:p.created});
  $('#ed').classList.remove('open');const cur=view[lbIdx]&&view[lbIdx].id;render();
  if($('#lb').classList.contains('open')){lbIdx=Math.max(0,view.findIndex(x=>x.id===cur));showLB()}};
$('#eddel').onclick=async e=>{
  const b=e.target;if(!b.dataset.sure){b.dataset.sure='1';b.textContent='Tap again to delete 🥺';return}
  const p=photos.find(x=>x.id===editId);if(p){if(p.builtin){await sPut('meta',{k:'ov:'+p.id,hidden:true});try{const saved=JSON.parse(localStorage.getItem('rish-gallery-captions')||'{}');saved[p.id]={k:'ov:'+p.id,hidden:true};localStorage.setItem('rish-gallery-captions',JSON.stringify(saved))}catch(e){}}else{URL.revokeObjectURL(p.url);await dbDel(p.id)}photos=photos.filter(x=>x!==p)}
  $('#ed').classList.remove('open');closeLB();render()};
['up','ed'].forEach(id=>$('#'+id).addEventListener('click',e=>{if(e.target.id===id)$('#'+id).classList.remove('open')}));

/* extras: music + message (IndexedDB stores 'tracks' and 'meta') */
const sAll=n=>useMem||!db?Promise.resolve([]):new Promise(r=>{try{const q=db.transaction(n).objectStore(n).getAll();q.onsuccess=()=>r(q.result);q.onerror=()=>r([])}catch(e){r([])}});
const sPut=(n,o)=>useMem||!db?Promise.resolve():new Promise(r=>{try{const t=db.transaction(n,'readwrite');t.objectStore(n).put(o);t.oncomplete=r;t.onerror=r}catch(e){r()}});
const sDel=(n,k)=>useMem||!db?Promise.resolve():new Promise(r=>{try{const t=db.transaction(n,'readwrite');t.objectStore(n).delete(k);t.oncomplete=r;t.onerror=r}catch(e){r()}});
$('#exportBtn').onclick=async()=>{
  const overrides=(await sAll('meta')).filter(m=>typeof m.k==='string'&&m.k.startsWith('ov:'));
  let mirror={};
  try{mirror=JSON.parse(localStorage.getItem('rish-gallery-captions')||'{}')}catch(e){}
  const mirrorOverrides=Object.values(mirror).filter(m=>m&&m.k);
  const merged=[...overrides];
  mirrorOverrides.forEach(m=>{if(!merged.some(x=>x.k===m.k))merged.push(m)});
  const message=msgData||(G.message?{k:'message',...G.message}:null);
  const message2=msgData2||(G.messages&&G.messages[1]?{k:'message2',...G.messages[1]}:null);
  const data={version:3,overrides:merged,message,message2};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download='gallery-captions.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('#importFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(!Array.isArray(data.overrides))throw new Error('Invalid caption backup');
    const mirror={};
    for(const override of data.overrides){
      await sPut('meta',override);
      if(override.k)mirror[override.k.replace(/^ov:/,'')]=override;
    }
    try{localStorage.setItem('rish-gallery-captions',JSON.stringify(mirror))}catch(e){}
    if(data.message&&typeof data.message==='object')await sPut('meta',{k:'message',title:data.message.title||'',text:data.message.text||'',sign:data.message.sign||''});
    if(data.message2&&typeof data.message2==='object')await sPut('meta',{k:'message2',title:data.message2.title||'',text:data.message2.text||'',sign:data.message2.sign||''});
    location.reload();
  }catch(error){alert('Could not import this caption backup.')}
  e.target.value='';
};
function videoAll(){return useMem||!db?Promise.resolve(videos.slice()):new Promise((resolve,reject)=>{let q;try{q=db.transaction('videos').objectStore('videos').getAll()}catch(e){reject(e);return}q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error||new Error('Could not load videos'))})}
function videoPut(video){return useMem||!db?Promise.resolve():new Promise((resolve,reject)=>{let t;try{t=db.transaction('videos','readwrite');t.objectStore('videos').put(video)}catch(e){reject(e);return}t.oncomplete=resolve;t.onerror=()=>reject(t.error||new Error('Could not save video'))})}
function videoDel(id){return useMem||!db?Promise.resolve():new Promise((resolve,reject)=>{let t;try{t=db.transaction('videos','readwrite');t.objectStore('videos').delete(id)}catch(e){reject(e);return}t.oncomplete=resolve;t.onerror=()=>reject(t.error||new Error('Could not delete video'))})}
const au=new Audio();let tracks=[],ti=-1,msgData=null,msgData2=null,activeMessage=1,shuf=true,hist=[];
const mt=s=>{s=Math.floor(s||0);return (s/60|0)+':'+String(s%60).padStart(2,'0')};
function drawTracks(){$('#tl').innerHTML=tracks.length?tracks.map((t,i)=>`<li class="${i===ti?'on':''}"><button class="tt" data-p="${i}">${i===ti&&!au.paused?'♪':'♡'} ${esc(t.name)}</button><button class="tn" data-n="${i}" aria-label="Memory note" title="Memory note">💭</button><button class="tx" data-d="${i}" aria-label="Delete song">✕</button></li>`).join(''):'<li class="mempty">🐰 no songs yet · add her favorites ♡</li>'}
function showNote(){const t=tracks[ti];$('#memnote').textContent=t&&t.note?'💭 '+t.note:''}
function playTrack(i,back){if(!tracks[i])return;if(!back&&ti>=0&&ti!==i)hist.push(ti);ti=i;au.src=tracks[i].url;au.play().catch(()=>{});$('#np').textContent=tracks[i].name;showNote();drawTracks()}
function randTrack(){if(tracks.length<2)return 0;let r;do{r=Math.floor(Math.random()*tracks.length)}while(r===ti);return r}
function nextTrack(d){if(!tracks.length)return;
  if(shuf){if(d<0&&hist.length){playTrack(hist.pop(),true);return}playTrack(randTrack());return}
  playTrack((ti+d+tracks.length)%tracks.length)}
au.onplay=au.onpause=()=>{$('#tplay').textContent=au.paused?'▶':'⏸';$('#vinyl').classList.toggle('spin',!au.paused);drawTracks()};
au.ontimeupdate=()=>{$('#tcur').textContent=mt(au.currentTime);if(au.duration)$('#seek').value=au.currentTime/au.duration*100};
au.onloadedmetadata=()=>$('#tdur').textContent=mt(au.duration);
au.onended=()=>nextTrack(1);
$('#seek').oninput=e=>{if(au.duration)au.currentTime=au.duration*e.target.value/100};
$('#tplay').onclick=()=>{if(ti<0){if(tracks.length)playTrack(shuf?randTrack():0);return}au.paused?au.play():au.pause()};
$('#tshuf').onclick=()=>{shuf=!shuf;$('#tshuf').setAttribute('aria-pressed',shuf);$('#tshuf').classList.toggle('on',shuf);hist=[]};
$('#tprev').onclick=()=>nextTrack(-1);$('#tnext').onclick=()=>nextTrack(1);
$('#tl').onclick=async e=>{
  const p=e.target.closest('[data-p]');if(p){+p.dataset.p===ti?($('#tplay').click()):playTrack(+p.dataset.p);return}
  const n=e.target.closest('[data-n]');
  if(n){const t=tracks[+n.dataset.n];if(!t)return;const v=prompt('What memory does this song hold? (shows while it plays)',t.note||'');if(v===null)return;
    t.note=v.trim();if(t.builtin)await sPut('meta',{k:'ov:'+t.id,hidden:false,note:t.note});else await sPut('tracks',{id:t.id,blob:t.blob,name:t.name,created:t.created,note:t.note});
    if(tracks[ti]===t)showNote();return}
  const d=e.target.closest('[data-d]');if(!d)return;
  if(!d.dataset.sure){d.dataset.sure='1';d.textContent='tap again 🥺';return}
  const i=+d.dataset.d,t=tracks[i];if(i===ti){au.pause();au.removeAttribute('src');ti=-1;$('#np').textContent='no song yet ♡';$('#memnote').textContent=''}else if(i<ti)ti--;
  hist=[];if(t.builtin)await sPut('meta',{k:'ov:'+t.id,hidden:true});else{URL.revokeObjectURL(t.url);await sDel('tracks',t.id)}tracks.splice(i,1);drawTracks()};
$('#mfile').onchange=async e=>{
  let n=0;for(const f of e.target.files){if(!(f.type.startsWith('audio/')||/\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(f.name)))continue;
    const o={id:'t'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),blob:f,name:f.name.replace(/\.[^.]+$/,''),created:Date.now()+n++};
    await sPut('tracks',{id:o.id,blob:o.blob,name:o.name,created:o.created});o.url=URL.createObjectURL(f);tracks.push(o)}
  e.target.value='';drawTracks();if(n)burst(innerWidth/2,innerHeight/2)};
function getMessage(index){
  if(index===2)return msgData2||(G.messages&&G.messages[1])||(G.messageTwo||{title:'Letter Two',text:'',sign:''});
  return msgData&&msgData.k==='message'?msgData:G.message||{title:'Dear Rish ♡',text:'',sign:''};
}
function drawMsg(){const m=getMessage(activeMessage);$('#ltitle').textContent=m.title||'';$('#lbody').textContent=m.text||'';$('#lsign').textContent=m.sign||'';$('#envs').textContent='tap to open Letter '+(activeMessage===1?'One':'Two')}
function selectMessage(index){activeMessage=index;setLetter(false);drawMsg();$('#letter1Btn').classList.toggle('on',index===1);$('#letter2Btn').classList.toggle('on',index===2)}

/* videos */
function isVideoFile(file){return file.type.startsWith('video/')||/\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)}
function drawVideos(){
  $('#videoGrid').innerHTML=videos.length?videos.map(v=>`<article class="video-card">
    <video src="${v.url}" controls playsinline preload="metadata" aria-label="${escAttr(v.caption)||'Video memory'}"></video>
    <p class="video-caption">${esc(v.caption)||'A little moment ♡'}</p>
    <button class="btn soft video-delete" data-vdel="${v.id}">✕ Remove</button>
  </article>`).join(''):'<p class="video-empty">🐰 Your video memories will appear here ♡</p>';
}
function drawVideoPending(){
  $('#vpvs').innerHTML=videoPending.map((v,i)=>`<div class="video-pv">
    <video src="${v.url}" muted playsinline preload="metadata"></video>
    <input class="in-f" data-vcaption="${i}" maxlength="100" placeholder="caption (optional)" value="${escAttr(v.caption)}">
    <button class="btn soft" style="padding:4px;box-shadow:none" data-vrm="${i}" aria-label="Remove video">✕</button>
  </div>`).join('');
}
function openVideoUpload(){videoPending=[];$('#vfile').value='';$('#vstatus').textContent='';drawVideoPending();$('#vup').classList.add('open')}
$('#addVideoBtn').onclick=openVideoUpload;
$('#vfile').onchange=e=>{
  [...e.target.files].filter(isVideoFile).forEach(file=>videoPending.push({file,url:URL.createObjectURL(file),caption:''}));
  e.target.value='';drawVideoPending();
};
$('#vpvs').oninput=e=>{const i=e.target.dataset.vcaption;if(i!==undefined)videoPending[+i].caption=e.target.value};
$('#vpvs').onclick=e=>{const b=e.target.closest('[data-vrm]');if(!b)return;const v=videoPending[+b.dataset.vrm];URL.revokeObjectURL(v.url);videoPending.splice(+b.dataset.vrm,1);drawVideoPending()};
$('#vsave').onclick=async()=>{
  $('#vstatus').textContent='';
  while(videoPending.length){
    const p=videoPending[0],o={id:'v'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),blob:p.file,caption:p.caption,created:Date.now()};
    try{await videoPut(o)}catch(e){$('#vstatus').textContent='Could not save this video. Your remaining videos are still selected; try a smaller file or check browser storage.';return}
    o.url=p.url;videos.push(o);videoPending.shift();drawVideoPending();
  }
  $('#vup').classList.remove('open');drawVideos();
  if(videos.length)burst(innerWidth/2,innerHeight/3);
};
$('#videoGrid').onclick=async e=>{
  const b=e.target.closest('[data-vdel]');if(!b)return;
  if(!b.dataset.sure){b.dataset.sure='1';b.textContent='Tap again to remove 🥺';return}
  const v=videos.find(x=>x.id===b.dataset.vdel);if(!v)return;
  try{if(v.builtin)await sPut('meta',{k:'ov:'+v.id,hidden:true});else await videoDel(v.id)}catch(err){b.textContent='Could not remove';return}
  if(!v.builtin)URL.revokeObjectURL(v.url);videos=videos.filter(x=>x!==v);drawVideos();
};
$('#vcancel').onclick=()=>{videoPending.forEach(v=>URL.revokeObjectURL(v.url));videoPending=[];$('#vup').classList.remove('open')};
$('#vup').addEventListener('click',e=>{if(e.target.id==='vup')$('#vcancel').click()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#vcancel').click()});
function setLetter(o){$('#lwrap').classList.toggle('open',o);$('#env').setAttribute('aria-expanded',o);$('#envs').textContent=o?'tap to close Letter '+(activeMessage===1?'One':'Two'):'tap to open Letter '+(activeMessage===1?'One':'Two')}
$('#env').onclick=e=>{const o=!$('#lwrap').classList.contains('open');setLetter(o);if(o){const r=e.currentTarget.getBoundingClientRect();burst(r.left+r.width/2,r.top+20)}};
$('#letter1Btn').onclick=()=>selectMessage(1);
$('#letter2Btn').onclick=()=>selectMessage(2);
$('#msgEdit').onclick=()=>{const m=getMessage(activeMessage);$('#mtitle').value=m.title||'';$('#mtext').value=m.text||'';$('#msign').value=m.sign||'';$('#mg').classList.add('open')};
$('#mcancel').onclick=()=>$('#mg').classList.remove('open');
$('#mg').addEventListener('click',e=>{if(e.target.id==='mg')$('#mg').classList.remove('open')});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#mg').classList.remove('open')});
$('#msavebtn').onclick=async()=>{
 const key=activeMessage===1?'message':'message2';
 const saved={k:key,title:$('#mtitle').value,text:$('#mtext').value,sign:$('#msign').value};
 await sPut('meta',saved);
 if(activeMessage===1)msgData=saved;else msgData2=saved;
 drawMsg();$('#mg').classList.remove('open');setLetter(true)
};
async function initExtras(){
  document.querySelectorAll('.rv').forEach(el=>io.observe(el));
  try{tracks=(await sAll('tracks')).sort((a,b)=>a.created-b.created);tracks.forEach(t=>t.url=URL.createObjectURL(t.blob))}catch(e){tracks=[]}
  tracks=(G.music||[]).map((g,i)=>({id:'bm'+i,builtin:true,url:g.src,name:g.name||'song '+(i+1),note:(ovs['bm'+i]&&ovs['bm'+i].note!==undefined)?ovs['bm'+i].note:(g.note||''),created:i-1e6})).filter(t=>!(ovs[t.id]&&ovs[t.id].hidden)).concat(tracks);
  try{videos=(await videoAll()).sort((a,b)=>a.created-b.created);videos.forEach(v=>v.url=URL.createObjectURL(v.blob))}catch(e){videos=[];$('#videoGrid').innerHTML='<p class="video-empty" role="alert">Could not load saved videos from this browser.</p>'}
  videos=G.videos.map((g,i)=>({id:'bv'+i,builtin:true,url:g.src,caption:g.caption||'',created:i-1e6})).filter(v=>!(ovs[v.id]&&ovs[v.id].hidden)).concat(videos);
  try{
    const saved=await sAll('meta');
    msgData=saved.find(m=>m.k==='message')||null;
    msgData2=saved.find(m=>m.k==='message2')||null;
  }catch(e){}
  drawTracks();drawVideos();selectMessage(1)}

/* theme */
$('#themeBtn').onclick=()=>{const r=document.documentElement,dark=r.dataset.theme?r.dataset.theme==='dark':matchMedia('(prefers-color-scheme:dark)').matches;r.dataset.theme=dark?'light':'dark'};

/* init */
(async()=>{
  buildTabs();await openDB();
  try{photos=(await dbAll()||[]).sort((a,b)=>a.created-b.created);photos.forEach(mkUrl)}catch(e){photos=[]}
  await loadBuiltins();
  render();initExtras();
})();
})();
