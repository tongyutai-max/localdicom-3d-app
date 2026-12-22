const $=id=>document.getElementById(id);
const LB=[['R','L'],['A','P'],['I','S']];
const lab=u=>{let a=0;for(let m=1;m<3;m++)if(Math.abs(u[m])>Math.abs(u[a]))a=m;return LB[a][u[a]>=0?1:0];};
const OPP={L:'R',R:'L',A:'P',P:'A',S:'I',I:'S'};
const KINDS=[['axial','sl-ax'],['coronal','sl-co'],['sagittal','sl-sa']];
let vol=null,vols={},P=null,wl={c:300,w:1500},wired=false;
const lut=new Uint8ClampedArray(65536),cache=new Map(),layout={};
function buildLut(){const lo=wl.c-wl.w/2;for(let i=0;i<65536;i++)lut[i]=255*(i-32768-lo)/wl.w;}
const cl=(v,n)=>Math.min(n-1,Math.max(0,v));
export function toMM(v,i,j,k){const a=i*v.spacing[0],b=j*v.spacing[1],c=k*v.spacing[2];return[0,1,2].map(m=>v.origin[m]+v.axes.x[m]*a+v.axes.y[m]*b+v.axes.z[m]*c);}
export function ijk(v,p){
  const d=[p[0]-v.origin[0],p[1]-v.origin[1],p[2]-v.origin[2]],A=v.axes,s=v.spacing;
  const f=(a,sp,n)=>cl(Math.round((d[0]*a[0]+d[1]*a[1]+d[2]*a[2])/sp),n);
  return[f(A.x,s[0],v.dims[0]),f(A.y,s[1],v.dims[1]),f(A.z,s[2],v.dims[2])];
}
export function huAt(v,p){const[i,j,k]=ijk(v,p);return v.data[(k*v.dims[1]+j)*v.dims[0]+i];}
export function planeInfo(kind,v,p){
  const[nx,ny,nz]=v.dims,[sx,sy,sz]=v.spacing,D=v.data,A=v.axes,[i,j,k]=ijk(v,p);
  if(kind==='axial'){const b=lab(A.y);return{w:nx,h:ny,pw:sx,ph:sy,ca:i,cb:j,key:'a'+k,get:(a,c)=>D[(k*ny+c)*nx+a],right:lab(A.x),bottom:b,top:OPP[b]};}
  if(kind==='coronal')return{w:nx,h:nz,pw:sx,ph:sz,ca:i,cb:nz-1-k,key:'c'+j,get:(a,c)=>D[((nz-1-c)*ny+j)*nx+a],right:lab(A.x),top:lab(A.z),bottom:OPP[lab(A.z)]};
  return{w:ny,h:nz,pw:sy,ph:sz,ca:ny-1-j,cb:nz-1-k,key:'s'+i,get:(a,c)=>D[((nz-1-c)*ny+(ny-1-a))*nx+i],right:OPP[lab(A.y)],top:lab(A.z),bottom:OPP[lab(A.z)]};
}
export function fromPlane(kind,v,p,a,c){
  const[nx,ny,nz]=v.dims,[i,j,k]=ijk(v,p);
  if(kind==='axial')return toMM(v,cl(a,nx),cl(c,ny),k);
  if(kind==='coronal')return toMM(v,cl(a,nx),j,cl(nz-1-c,nz));
  return toMM(v,i,cl(ny-1-a,ny),cl(nz-1-c,nz));
}
function image(kind,info){
  const key=info.key+'|'+wl.c+'|'+wl.w;let e=cache.get(kind);
  if(e&&e.key===key&&e.vol===vol)return e.cv;
  const cv=(e&&e.cv&&e.cv.width===info.w&&e.cv.height===info.h)?e.cv:document.createElement('canvas');
  cv.width=info.w;cv.height=info.h;
  const ctx=cv.getContext('2d'),img=ctx.createImageData(info.w,info.h),d=img.data;let o=0;
  for(let b=0;b<info.h;b++)for(let a=0;a<info.w;a++){const g=lut[info.get(a,b)+32768];d[o++]=g;d[o++]=g;d[o++]=g;d[o++]=255;}
  ctx.putImageData(img,0,0);cache.set(kind,{key,cv,vol});return cv;
}
function drawPlane(kind,id){
  const cv=$(id),W=cv.clientWidth,H=cv.clientHeight;if(!W||!H||!vol)return;
  const dpr=Math.min(window.devicePixelRatio||1,2),pw=Math.round(W*dpr),ph=Math.round(H*dpr);
  if(cv.width!==pw||cv.height!==ph){cv.width=pw;cv.height=ph;}
  const info=planeInfo(kind,vol,P),im=image(kind,info),ctx=cv.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  const s=Math.min(W/(info.w*info.pw),H/(info.h*info.ph))*0.98,dw=info.w*info.pw*s,dh=info.h*info.ph*s,ox=(W-dw)/2,oy=(H-dh)/2;
  layout[kind]={ox,oy,vx:info.pw*s,vy:info.ph*s,w:info.w,h:info.h};
  ctx.imageSmoothingEnabled=true;ctx.drawImage(im,ox,oy,dw,dh);
  const x=ox+(info.ca+0.5)*info.pw*s,y=oy+(info.cb+0.5)*info.ph*s;
  ctx.strokeStyle='rgba(255,213,74,0.85)';ctx.lineWidth=1;ctx.beginPath();
  ctx.moveTo(x,oy);ctx.lineTo(x,y-6);ctx.moveTo(x,y+6);ctx.lineTo(x,oy+dh);ctx.moveTo(ox,y);ctx.lineTo(x-6,y);ctx.moveTo(x+6,y);ctx.lineTo(ox+dw,y);ctx.stroke();
  ctx.fillStyle='#ffd54a';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(info.right,ox+dw-9,oy+dh/2);ctx.fillText(OPP[info.right],ox+9,oy+dh/2);ctx.fillText(info.top,ox+dw/2,oy+9);ctx.fillText(info.bottom,ox+dw/2,oy+dh-9);
  ctx.textAlign='left';ctx.fillText(kind,4,H-8);
}
export function renderSlices(){
  const wrap=$('slwrap');if(!vol||!wrap||wrap.hidden)return;
  for(const[k,id]of KINDS)drawPlane(k,id);
  const[i,j,k]=ijk(vol,P),hu=vol.data[(k*vol.dims[1]+j)*vol.dims[0]+i];
  $('sl-info').textContent='HU '+hu+' | voxel '+i+','+j+','+k+' | L '+P[0].toFixed(1)+'  P '+P[1].toFixed(1)+'  S '+P[2].toFixed(1)+' mm';
}
export function getPoint(){return P?P.slice():null;}
export function clearSlices(){vol=null;vols={};P=null;cache.clear();}
function setActive(name){
  const v=vols[name];if(!v)return;
  const keep=P;vol=v;cache.clear();
  P=keep?toMM(v,...ijk(v,keep)):toMM(v,v.dims[0]>>1,v.dims[1]>>1,v.dims[2]>>1);
}
function wire(){
  if(wired)return;wired=true;buildLut();
  for(const[kind,id]of KINDS){
    const cv=$(id);let down=false;
    const set=e=>{if(!vol)return;const r=cv.getBoundingClientRect(),L=layout[kind];if(!L)return;
      const a=Math.floor((e.clientX-r.left-L.ox)/L.vx),b=Math.floor((e.clientY-r.top-L.oy)/L.vy);
      P=fromPlane(kind,vol,P,Math.min(L.w-1,Math.max(0,a)),Math.min(L.h-1,Math.max(0,b)));renderSlices();};
    cv.addEventListener('pointerdown',e=>{down=true;cv.setPointerCapture(e.pointerId);set(e);});
    cv.addEventListener('pointermove',e=>{if(down)set(e);});
    const up=()=>{down=false;};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  }
  const upd=()=>{wl={c:+$('sl-c').value,w:Math.max(1,+$('sl-w').value)};$('sl-wlv').textContent='C '+wl.c+' / W '+wl.w;buildLut();renderSlices();};
  $('sl-c').oninput=upd;$('sl-w').oninput=upd;
  for(const b of document.querySelectorAll('#slpresets button'))b.onclick=()=>{const[c,w]=b.dataset.wl.split(',');$('sl-c').value=c;$('sl-w').value=w;upd();};
  $('sl-vol').onchange=()=>{setActive($('sl-vol').value);renderSlices();};
  addEventListener('resize',renderSlices);
  upd();
}
export function initSlices(v){
  wire();
  vols={};if(v.bone)vols.bone=v.bone;if(v.skin)vols.skin=v.skin;
  const names=Object.keys(vols),sel=$('sl-vol');sel.replaceChildren();
  for(const n of names){const o=document.createElement('option');o.value=n;o.textContent=(n==='bone'?'Bone':'Skin')+' series';sel.append(o);}
  sel.hidden=names.length<2||vols.bone===vols.skin;
  if(!names.length)return;
  const first=vols.bone?'bone':'skin';sel.value=first;setActive(first);
}
