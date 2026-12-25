import{sampleSpline,curveLen}from'./spline.js';
const $=id=>document.getElementById(id);
const LB=[['R','L'],['A','P'],['I','S']];
const lab=u=>{let a=0;for(let m=1;m<3;m++)if(Math.abs(u[m])>Math.abs(u[a]))a=m;return LB[a][u[a]>=0?1:0];};
const OPP={L:'R',R:'L',A:'P',P:'A',S:'I',I:'S'};
const KINDS=[['axial','sl-ax'],['coronal','sl-co'],['sagittal','sl-sa']];
let vol=null,vols={},P=null,wl={c:300,w:1500},wired=false,tool='nav',lastMeas=null,ms=[],pend=[],cur=null,drag=null,onChange=()=>{};
const pendTool=()=>tool==='nav'?lastMeas:tool;
export const setOnChange=f=>{onChange=f;};
const lut=new Uint8ClampedArray(65536),cache=new Map(),layout={};
const zoom={axial:{z:1,x:0,y:0},coronal:{z:1,x:0,y:0},sagittal:{z:1,x:0,y:0}};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function resetZoom(){for(const k in zoom){zoom[k].z=1;zoom[k].x=0;zoom[k].y=0;}renderSlices();}
function buildLut(){const lo=wl.c-wl.w/2;for(let i=0;i<65536;i++)lut[i]=255*(i-32768-lo)/wl.w;}
const cl=(v,n)=>Math.min(n-1,Math.max(0,v));
export function ijkF(v,p){const d=[p[0]-v.origin[0],p[1]-v.origin[1],p[2]-v.origin[2]],A=v.axes,s=v.spacing,f=(a,sp)=>(d[0]*a[0]+d[1]*a[1]+d[2]*a[2])/sp;return[f(A.x,s[0]),f(A.y,s[1]),f(A.z,s[2])];}
export function proj(kind,v,p){const[i,j,k]=ijkF(v,p),ny=v.dims[1],nz=v.dims[2];return kind==='axial'?{a:i,b:j,n:k}:kind==='coronal'?{a:i,b:nz-1-k,n:j}:{a:ny-1-j,b:nz-1-k,n:i};}
export function fromPlaneF(kind,v,p,a,c){const[nx,ny,nz]=v.dims,[i,j,k]=ijk(v,p);if(kind==='axial')return toMM(v,a,c,k);if(kind==='coronal')return toMM(v,a,j,nz-1-c);return toMM(v,i,ny-1-a,nz-1-c);}
export const dist3=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
export function angle3(a,b,c){const u=[a[0]-b[0],a[1]-b[1],a[2]-b[2]],w=[c[0]-b[0],c[1]-b[1],c[2]-b[2]],nu=Math.hypot(u[0],u[1],u[2]),nw=Math.hypot(w[0],w[1],w[2]);if(!nu||!nw)return NaN;return Math.acos(Math.max(-1,Math.min(1,(u[0]*w[0]+u[1]*w[1]+u[2]*w[2])/(nu*nw))))*180/Math.PI;}
export function roiStats(kind,v,P0,a0,a1,c0,c1){const info=planeInfo(kind,v,P0);let n=0,s=0,s2=0,mn=1e9,mx=-1e9;for(let c=c0;c<=c1;c++)for(let a=a0;a<=a1;a++){const h=info.get(a,c);n++;s+=h;s2+=h*h;if(h<mn)mn=h;if(h>mx)mx=h;}const mean=s/n;return{n,mean,sd:Math.sqrt(Math.max(0,s2/n-mean*mean)),min:mn,max:mx,area:n*info.pw*info.ph};}
const roiBox=d=>({a0:Math.min(d.a,d.na),a1:Math.max(d.a,d.na),c0:Math.min(d.c,d.nc),c1:Math.max(d.c,d.nc)});
const roiCorners=d=>{const b=roiBox(d);return[[b.a0-.5,b.c0-.5],[b.a1+.5,b.c0-.5],[b.a1+.5,b.c1+.5],[b.a0-.5,b.c1+.5]].map(q=>fromPlaneF(d.kind,vol,d.P0,q[0],q[1]));};
function mtext(t,pts,closed){if(t==='d'&&pts.length>=2)return[dist3(pts[0],pts[1]).toFixed(1)+' mm'];if(t==='a'&&pts.length>=3){const g=angle3(pts[0],pts[1],pts[2]);return isNaN(g)?null:[g.toFixed(1)+'\u00b0'];}if(t==='s'&&pts.length>=2){const c=closed&&pts.length>=3;return[(c?'Perimeter ':'Length ')+curveLen(sampleSpline(pts,c)).toFixed(1)+' mm'];}return null;}
export function samp(v,x,y,z){
  const nx=v.dims[0],ny=v.dims[1],nz=v.dims[2];x=Math.min(nx-1,Math.max(0,x));y=Math.min(ny-1,Math.max(0,y));z=Math.min(nz-1,Math.max(0,z));
  const i=Math.min(nx-2,Math.floor(x)),j=Math.min(ny-2,Math.floor(y)),k=Math.min(nz-2,Math.floor(z)),fx=x-i,fy=y-j,fz=z-k,D=v.data,o=(k*ny+j)*nx+i,sy=nx,sz=nx*ny;
  const c00=D[o]*(1-fx)+D[o+1]*fx,c10=D[o+sy]*(1-fx)+D[o+sy+1]*fx,c01=D[o+sz]*(1-fx)+D[o+sz+1]*fx,c11=D[o+sy+sz]*(1-fx)+D[o+sy+sz+1]*fx;
  return(c00*(1-fy)+c10*fy)*(1-fz)+(c01*(1-fy)+c11*fy)*fz;
}
export function rayHit(v,o,d,thr){
  const a=ijkF(v,o),b=ijkF(v,[o[0]+d[0],o[1]+d[1],o[2]+d[2]]),dv=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],lo=-0.5,hi=[v.dims[0]-0.5,v.dims[1]-0.5,v.dims[2]-0.5];
  let t0=0,t1=Infinity;
  for(let m=0;m<3;m++){if(Math.abs(dv[m])<1e-9){if(a[m]<lo||a[m]>hi[m])return null;continue;}let u=(lo-a[m])/dv[m],w=(hi[m]-a[m])/dv[m];if(u>w){const x=u;u=w;w=x;}t0=Math.max(t0,u);t1=Math.min(t1,w);}
  if(!(t1>=t0))return null;
  const step=0.5*Math.min(v.spacing[0],v.spacing[1],v.spacing[2]),at=t=>samp(v,a[0]+dv[0]*t,a[1]+dv[1]*t,a[2]+dv[2]*t);
  for(let t=t0;t<=t1;t+=step){if(at(t)>=thr){if(t===t0)return t;let l=t-step,h=t;for(let n=0;n<14;n++){const mid=(l+h)/2;if(at(mid)>=thr)h=mid;else l=mid;}return h;}}
  return null;
}
const mname=m=>m.t==='d'?'Distance '+m.text[0]:m.t==='a'?'Angle '+m.text[0]:m.t==='s'?'Spline '+m.text[0]:'ROI '+m.kind+' '+m.text.join(' | ');
function updList(){const e=$('mlist');if(!e)return;e.hidden=!ms.length;e.textContent=ms.length?'Approximate, not for diagnostic use\n'+ms.map((m,i)=>(i+1)+'. '+mname(m)).join('\n'):'';}
export function measLabel(){const last=ms.length?mname(ms[ms.length-1]):'',pt=pendTool();let h='';if(pt==='dist'||pt==='angle')h=pend.length?'Next: point '+(pend.length+1)+' of '+(pt==='angle'?3:2)+(tool==='nav'?' (Nav: tap the tool again to continue)':''):'';else if(pt==='spline')h=pend.length?'Spline: '+pend.length+' points'+(tool==='nav'?' (Nav: tap Spline to continue)':', tap Finish when done')+(pend.length>=2?'\n'+mtext('s',pend,false)[0]+' so far':''):(tool==='spline'?'Spline: place points, then tap Finish':'');return[last,h].filter(Boolean).join('\n');}
export const getMeas=()=>({ms,pend,tool:pendTool()});
function commitPoint(p){if(!vol)return;pend.push(p);P=p.slice();if(tool!=='spline'){const t=tool==='angle'?'a':'d';if(pend.length>=(t==='a'?3:2)){ms.push({t,pts:pend.slice(),text:mtext(t,pend)});pend=[];}}updList();renderSlices();}
export function finishSpline(){
  if(pendTool()!=='spline'||pend.length<2)return;
  const cb=$('m3-closed'),closed=!!(cb&&cb.checked)&&pend.length>=3;
  ms.push({t:'s',pts:pend.slice(),closed,text:mtext('s',pend,closed)});pend=[];cur=null;updList();renderSlices();
}
function setTool(t){
  if(t==='nav'){if(tool!=='nav')lastMeas=(tool==='roi')?null:tool;}
  else{const keep=tool==='nav'&&t===lastMeas&&pend.length>0;if(!keep)pend=[];lastMeas=null;}
  tool=t;cur=null;drag=null;
  for(const b of document.querySelectorAll('#mtools button[data-tool]'))b.classList.toggle('on',b.dataset.tool===t);renderSlices();
}
export const setToolExt=setTool;
export function addMeasPoint(p,def){if(tool!=='dist'&&tool!=='angle'&&tool!=='spline')setTool(def||'dist');commitPoint(p);}
export function undoMeas(){if(pend.length)pend.pop();else ms.pop();cur=null;updList();renderSlices();}
export function clearMeas(){ms=[];pend=[];cur=null;drag=null;lastMeas=null;updList();renderSlices();}
function hint(){return tool==='dist'?'Distance: point '+(pend.length+1)+' of 2 (drag to aim, release to place)':tool==='angle'?'Angle: point '+(pend.length+1)+' of 3, point 2 is the vertex (drag to aim, release to place)':tool==='spline'?'Spline: point '+(pend.length+1)+' (drag to aim, release to place), then Finish. Use the slice slider to change slice':tool==='roi'?'ROI: drag a rectangle on any slice':(tool==='nav'&&pend.length&&lastMeas)?'Paused with '+pend.length+' point(s): move to the slice you want, then tap '+(lastMeas==='dist'?'Dist':lastMeas==='angle'?'Angle':'Spline')+' to continue':'';}
function lbl(ctx,text,ax,ay,W,H){
  ctx.save();ctx.font='11px sans-serif';ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.lineJoin='round';
  const wmax=Math.max(...text.map(t=>ctx.measureText(t).width));
  const tx=Math.min(Math.max(2,ax+6),Math.max(2,W-wmax-2)),ty=Math.min(Math.max(12,ay-6),H-4-(text.length-1)*13);
  text.forEach((t,i)=>{ctx.lineWidth=3;ctx.strokeStyle='rgba(0,0,0,0.85)';ctx.strokeText(t,tx,ty+i*13);ctx.fillStyle='#fff';ctx.fillText(t,tx,ty+i*13);});
  ctx.restore();
}
function drawMeas(ctx,kind,info,s,ox,oy,W,H){
  const ix=ijk(vol,P),cn=kind==='axial'?ix[2]:kind==='coronal'?ix[1]:ix[0],items=ms.slice(),pt=pendTool();
  if((pt==='dist'||pt==='angle'||pt==='spline')&&(pend.length||cur)){const t=pt==='angle'?'a':pt==='spline'?'s':'d',pts=pend.concat(cur?[cur]:[]);items.push({t,pts,closed:false,text:mtext(t,pts,false),pre:true});}
  if(tool==='roi'&&drag)items.push({t:'r',pts:roiCorners(drag),text:null,pre:true});
  const toXY=p=>{const q=proj(kind,vol,p);return{x:ox+(q.a+0.5)*info.pw*s,y:oy+(q.b+0.5)*info.ph*s,n:q.n};};
  for(const m of items){
    const pr=m.pts.map(toXY),col=m.pre?'#ffb347':'#38e1ff';
    if(m.t==='s'){
      const cr=sampleSpline(m.pts,!!m.closed).map(toXY);
      ctx.save();ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1.5;
      for(let i=1;i<cr.length;i++){const a=cr[i-1],b=cr[i],o2=Math.abs(a.n-cn)<=0.5001&&Math.abs(b.n-cn)<=0.5001;ctx.globalAlpha=o2?1:0.3;ctx.setLineDash(o2?[]:[3,3]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
      ctx.setLineDash([]);let hit=null;
      for(const q of pr){const o2=Math.abs(q.n-cn)<=0.5001;ctx.globalAlpha=o2?1:0.35;ctx.beginPath();ctx.arc(q.x,q.y,3,0,6.2832);ctx.fill();if(o2&&!hit)hit=q;}
      ctx.restore();
      if(hit&&m.text)lbl(ctx,m.text,hit.x,hit.y,W,H);
      continue;
    }
    const on=pr.every(q=>Math.abs(q.n-cn)<=0.5001);
    ctx.save();ctx.globalAlpha=on?1:0.4;ctx.setLineDash(on?[]:[4,3]);ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1.5;
    ctx.beginPath();pr.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));if(m.t==='r')ctx.closePath();ctx.stroke();
    if(m.t!=='r')for(const q of pr){ctx.beginPath();ctx.arc(q.x,q.y,3,0,6.2832);ctx.fill();}
    ctx.restore();
    if(on&&m.text){
      let ax,ay;if(m.t==='d'){ax=(pr[0].x+pr[1].x)/2;ay=(pr[0].y+pr[1].y)/2;}else if(m.t==='a'){ax=pr[1].x;ay=pr[1].y;}else{ax=Math.min(...pr.map(q=>q.x));ay=Math.max(...pr.map(q=>q.y))+12;}
      lbl(ctx,m.text,ax,ay,W,H);
    }
  }
}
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
  const info=planeInfo(kind,vol,P),im=image(kind,info),ctx=cv.getContext('2d'),zs=zoom[kind];
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  const base=Math.min(W/(info.w*info.pw),H/(info.h*info.ph))*0.98,s=base*zs.z,dw=info.w*info.pw*s,dh=info.h*info.ph*s;
  if(zs.z<=1.0001){zs.z=1;zs.x=0;zs.y=0;}else{zs.x=clamp(zs.x,-dw/2,dw/2);zs.y=clamp(zs.y,-dh/2,dh/2);}
  const ox=W/2+zs.x-dw/2,oy=H/2+zs.y-dh/2;
  layout[kind]={ox,oy,vx:info.pw*s,vy:info.ph*s,w:info.w,h:info.h,base,W,H};
  ctx.imageSmoothingEnabled=true;ctx.drawImage(im,ox,oy,dw,dh);
  const x=ox+(info.ca+0.5)*info.pw*s,y=oy+(info.cb+0.5)*info.ph*s;
  ctx.strokeStyle='rgba(255,213,74,0.85)';ctx.lineWidth=1;ctx.beginPath();
  ctx.moveTo(x,oy);ctx.lineTo(x,y-6);ctx.moveTo(x,y+6);ctx.lineTo(x,oy+dh);ctx.moveTo(ox,y);ctx.lineTo(x-6,y);ctx.moveTo(x+6,y);ctx.lineTo(ox+dw,y);ctx.stroke();
  drawMeas(ctx,kind,info,s,ox,oy,W,H);
  ctx.fillStyle='#ffd54a';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  const cx=clamp(ox+dw/2,9,W-9),cy=clamp(oy+dh/2,9,H-9);
  ctx.fillText(info.right,clamp(ox+dw-9,9,W-9),cy);ctx.fillText(OPP[info.right],clamp(ox+9,9,W-9),cy);ctx.fillText(info.top,cx,clamp(oy+9,9,H-9));ctx.fillText(info.bottom,cx,clamp(oy+dh-9,9,H-9));
  ctx.textAlign='left';ctx.fillText(kind+(zs.z>1?' '+zs.z.toFixed(1)+'x':''),4,H-8);
}
function posInfo(){const kind=$('sl-pl').value,[i,j,k]=ijk(vol,P);return kind==='axial'?{kind,n:vol.dims[2],v:k}:kind==='coronal'?{kind,n:vol.dims[1],v:j}:{kind,n:vol.dims[0],v:i};}
function syncPos(){const s=$('sl-pos');if(!s||!vol)return;const q=posInfo();s.max=q.n-1;s.value=q.v;$('sl-posv').textContent=(q.v+1)+'/'+q.n;}
function setPos(val){if(!vol)return;const q=posInfo(),v=Math.min(q.n-1,Math.max(0,Math.round(val))),[i,j,k]=ijk(vol,P);P=q.kind==='axial'?toMM(vol,i,j,v):q.kind==='coronal'?toMM(vol,i,v,k):toMM(vol,v,j,k);renderSlices();}
export function renderSlices(){
  onChange();
  const wrap=$('slwrap');if(!vol||!wrap||wrap.hidden)return;
  for(const[k,id]of KINDS)drawPlane(k,id);
  syncPos();
  const[i,j,k]=ijk(vol,P),hu=vol.data[(k*vol.dims[1]+j)*vol.dims[0]+i];
  const h=hint();$('sl-info').textContent='HU '+hu+' | voxel '+i+','+j+','+k+' | L '+P[0].toFixed(1)+'  P '+P[1].toFixed(1)+'  S '+P[2].toFixed(1)+' mm'+(h?'\n'+h:'');
}
export function getPoint(){return P?P.slice():null;}
export function clearSlices(){vol=null;vols={};P=null;cache.clear();ms=[];pend=[];cur=null;drag=null;tool='nav';lastMeas=null;for(const k in zoom){zoom[k].z=1;zoom[k].x=0;zoom[k].y=0;}updList();}
function setActive(name){
  const v=vols[name];if(!v)return;
  const keep=P;if(vol!==v){ms=[];pend=[];cur=null;drag=null;lastMeas=null;updList();}vol=v;cache.clear();
  P=keep?toMM(v,...ijk(v,keep)):toMM(v,v.dims[0]>>1,v.dims[1]>>1,v.dims[2]>>1);
}
function wire(){
  if(wired)return;wired=true;buildLut();
  for(const[kind,id]of KINDS){
    const cv=$(id);let down=false,g=null;const ptr=new Map();
    const rel=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top];};
    const gm=()=>{const a=[...ptr.values()];return{m:[(a[0][0]+a[1][0])/2,(a[0][1]+a[1][1])/2],d:Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1])};};
    const set=e=>{if(!vol)return;const r=cv.getBoundingClientRect(),L=layout[kind];if(!L)return;
      const a=Math.floor((e.clientX-r.left-L.ox)/L.vx),b=Math.floor((e.clientY-r.top-L.oy)/L.vy);
      P=fromPlane(kind,vol,P,Math.min(L.w-1,Math.max(0,a)),Math.min(L.h-1,Math.max(0,b)));renderSlices();};
    const pos=e=>{const r=cv.getBoundingClientRect(),L=layout[kind];if(!L)return null;return{af:Math.min(L.w-1,Math.max(0,(e.clientX-r.left-L.ox)/L.vx-0.5)),cf:Math.min(L.h-1,Math.max(0,(e.clientY-r.top-L.oy)/L.vy-0.5))};};
    const end=e=>{ptr.delete(e.pointerId);if(ptr.size<2)g=null;};
    cv.addEventListener('pointerdown',e=>{
      cv.setPointerCapture(e.pointerId);ptr.set(e.pointerId,rel(e));
      if(ptr.size===2){
        down=false;cur=null;drag=null;
        const L=layout[kind],zs=zoom[kind],q=gm();
        if(L&&q.d>1)g={z0:zs.z,d0:q.d,qx:(q.m[0]-L.W/2-zs.x)/(L.base*zs.z),qy:(q.m[1]-L.H/2-zs.y)/(L.base*zs.z)};
        renderSlices();return;
      }
      if(ptr.size>2)return;
      down=true;
      if(tool==='nav'){set(e);return;}
      const q=pos(e);if(!q||!vol)return;
      if(tool==='roi'){const a=Math.round(q.af),c=Math.round(q.cf);drag={kind,P0:P.slice(),a,c,na:a,nc:c};}else cur=fromPlaneF(kind,vol,P,q.af,q.cf);
      renderSlices();});
    cv.addEventListener('pointermove',e=>{
      if(ptr.has(e.pointerId))ptr.set(e.pointerId,rel(e));
      if(g&&ptr.size===2){
        const L=layout[kind],zs=zoom[kind],q=gm();if(!L)return;
        const z1=clamp(g.z0*q.d/g.d0,1,10);
        zs.z=z1;zs.x=q.m[0]-L.W/2-g.qx*L.base*z1;zs.y=q.m[1]-L.H/2-g.qy*L.base*z1;
        renderSlices();return;
      }
      if(!down)return;
      if(tool==='nav'){set(e);return;}
      const q=pos(e);if(!q||!vol)return;
      if(tool==='roi'){if(drag&&drag.kind===kind){drag.na=Math.round(q.af);drag.nc=Math.round(q.cf);}}else cur=fromPlaneF(kind,vol,P,q.af,q.cf);
      renderSlices();});
    cv.addEventListener('pointerup',e=>{
      end(e);
      if(!down)return;down=false;if(tool==='nav'||!vol)return;
      if(tool==='roi'){if(drag&&drag.kind===kind){const b=roiBox(drag),st=roiStats(kind,vol,drag.P0,b.a0,b.a1,b.c0,b.c1);
        ms.push({t:'r',kind,P0:drag.P0,pts:roiCorners(drag),text:['mean '+st.mean.toFixed(1)+' \u00b1'+st.sd.toFixed(1)+' HU','min '+st.min+' max '+st.max,'n '+st.n+' | '+st.area.toFixed(0)+' mm\u00b2'],st});}
        drag=null;}
      else if(cur){const p=cur;cur=null;commitPoint(p);return;}
      updList();renderSlices();});
    cv.addEventListener('pointercancel',e=>{end(e);down=false;cur=null;drag=null;renderSlices();});
  }
  const upd=()=>{wl={c:+$('sl-c').value,w:Math.max(1,+$('sl-w').value)};$('sl-wlv').textContent='C '+wl.c+' / W '+wl.w;buildLut();renderSlices();};
  $('sl-c').oninput=upd;$('sl-w').oninput=upd;
  for(const b of document.querySelectorAll('#slpresets button'))b.onclick=()=>{const[c,w]=b.dataset.wl.split(',');$('sl-c').value=c;$('sl-w').value=w;upd();};
  for(const b of document.querySelectorAll('#mtools button[data-tool]'))b.onclick=()=>setTool(b.dataset.tool);
  $('m-undo').onclick=undoMeas;
  $('m-clear').onclick=clearMeas;
  $('m-finish').onclick=finishSpline;
  $('sl-pl').onchange=renderSlices;
  $('sl-pos').oninput=()=>setPos(+$('sl-pos').value);
  $('sl-prev').onclick=()=>{if(vol)setPos(posInfo().v-1);};
  $('sl-next').onclick=()=>{if(vol)setPos(posInfo().v+1);};
  $('sl-zr').onclick=resetZoom;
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
