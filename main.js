import{fromFiles,fromZip,scanEntries}from'./scan.js';
import{autoPick}from'./series.js';
import{drawThumb}from'./thumb.js';
import{setupVolumeUI,clearVolumes}from'./volui.js';
const VERSION='0.5.1',$=id=>document.getElementById(id);
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;};
let st=null,stop=false,hadCtl=!!(navigator.serviceWorker&&navigator.serviceWorker.controller);
$('ver').textContent='v'+VERSION;
const net=()=>{$('net').textContent=navigator.onLine?'online':'offline';};
addEventListener('online',net);addEventListener('offline',net);net();
async function swStatus(){
  if(!('serviceWorker'in navigator)){$('sw').textContent='no service worker';return;}
  let n=0;try{for(const k of(await caches.keys()).filter(k=>k.startsWith('localdicom3d-')))n+=(await(await caches.open(k)).keys()).length;}catch(e){}
  $('sw').textContent=(navigator.serviceWorker.controller?'offline ready':'not offline-ready yet: reload once while online')+' ('+n+' files cached)';
}
if('serviceWorker'in navigator){
  navigator.serviceWorker.register('./sw.js').then(reg=>{
    const ask=()=>{$('upd').hidden=false;$('upd').onclick=()=>reg.waiting&&reg.waiting.postMessage('skipWaiting');};
    if(reg.waiting&&navigator.serviceWorker.controller)ask();
    reg.addEventListener('updatefound',()=>{const w=reg.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)ask();});});
    swStatus();
  },()=>{$('sw').textContent='service worker failed';});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadCtl)location.reload();else{hadCtl=true;swStatus();}});
}
const show=id=>{for(const s of['landing','progress','picker'])$(s).hidden=s!==id;};
function reset(){clearVolumes();st=null;stop=true;$('list').replaceChildren();$('skipped').replaceChildren();$('folder').value='';$('zip').value='';show('landing');}
async function run(getEntries){
  stop=false;show('progress');$('pmsg').textContent='Reading files...';
  try{
    const entries=await getEntries();
    const r=await scanEntries(entries,{onProgress:(d,t)=>{$('pmsg').textContent='Scanning '+d+' / '+t;},cancelled:()=>stop});
    if(stop){reset();return;}
    st={r,sel:autoPick(r.series),all:false};render();
  }catch(e){show('landing');$('out').textContent='Error: '+(e.message||e);}
}
$('folder').addEventListener('change',e=>{if(e.target.files.length)run(async()=>fromFiles(e.target.files));});
$('zip').addEventListener('change',e=>{if(e.target.files[0])run(()=>fromZip(e.target.files[0]));});
$('cancel').onclick=()=>{stop=true;};
$('close').onclick=reset;
$('showall').onchange=e=>{st.all=e.target.checked;render();};
const fmt=v=>v==null?'?':(Math.round(v*100)/100);
function render(){
  const{r,sel}=st;show('picker');
  $('sum').textContent='Files '+r.total+' | DICOM '+r.dicom+' | Series '+r.series.length+' | Skipped '+r.skipped.length;
  const nm=id=>id==null?'none':'#'+(r.series[id].num??r.series[id].id)+' '+(r.series[id].desc||'(no description)');
  $('pick').textContent='Skin from: '+nm(sel.skin)+'  |  Bone from: '+nm(sel.bone)+'  (auto-pick is a heuristic)';
  const list=$('list');list.replaceChildren();
  const thumbs=[];
  for(const s of r.series){
    if(s.hidden&&!st.all)continue;
    const c=el('div','card'),cv=el('canvas');cv.width=cv.height=96;c.append(cv);
    const b=el('div','info');
    b.append(el('div','t','#'+(s.num??s.id)+'  '+(s.desc||'(no description)')));
    b.append(el('div','m',[s.modality,s.orient,s.n+' slices',fmt(s.thick)+' mm thick'+(s.step?' / '+fmt(s.step)+' mm step':''),s.rows+'x'+s.cols,fmt(s.px)+' mm px'].join(' | ')));
    b.append(el('div','m','Kernel: '+(s.kernel||'?')+' | Contrast: '+s.contrast+(s.bodyPart?' | '+s.bodyPart:'')+(s.codec?' | '+s.codec+' (decoded locally)':'')));
    if(s.zrange)b.append(el('div','m','Position range: '+fmt(s.zrange[0])+' to '+fmt(s.zrange[1])+' mm'));
    for(const f of s.flags)b.append(el('div','w','! '+f));
    const row=el('div','row');
    for(const k of['skin','bone']){
      const btn=el('button',sel[k]===s.id?'on':'',(sel[k]===s.id?'✓ ':'')+k);
      btn.onclick=()=>{sel[k]=sel[k]===s.id?null:s.id;render();};row.append(btn);
    }
    b.append(row);c.append(b);list.append(c);thumbs.push([s,cv]);
  }
  (async()=>{for(const[s,cv]of thumbs){if(!st||st.r!==r)return;await drawThumb(s,cv);}})();
  const sk=$('skipped');sk.replaceChildren();
  const g={};for(const x of r.skipped)(g[x.reason]=g[x.reason]||[]).push(x.name);
  for(const[reason,names]of Object.entries(g)){sk.append(el('div','m',reason+': '+names.length));for(const n of names.slice(0,8))sk.append(el('div','f',n));}
  setupVolumeUI(()=>st);
  $('hid').textContent=r.series.filter(s=>s.hidden).length+' hidden series (localizers, <5 slices, non-CT/MR)';
}
