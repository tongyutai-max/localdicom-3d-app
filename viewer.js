import{extractSurface}from'./mesh.js';
import{presetR,rotateR,persp,viewProj,rotColumnMajor,invert4,unproject}from'./cam.js';
import{sampleSpline}from'./spline.js';
import{initSlices,renderSlices,getPoint,clearSlices,setOnChange,measLabel,getMeas,addMeasPoint,undoMeas,clearMeas,setToolExt,rayHit,finishSpline}from'./slices.js';
const $=id=>document.getElementById(id);
const FOV=35*Math.PI/180;
const VS=`#version 300 es
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNrm;
uniform mat4 uMVP;uniform mat3 uRot;out vec3 vN;
void main(){vN=uRot*aNrm;gl_Position=uMVP*vec4(aPos,1.0);}`;
const FS=`#version 300 es
precision highp float;in vec3 vN;uniform vec4 uColor;out vec4 o;
void main(){vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;
float a=max(dot(n,normalize(vec3(0.35,0.55,1.0))),0.0);
float b=max(dot(n,normalize(vec3(-0.7,-0.3,0.4))),0.0);
float rim=pow(1.0-max(n.z,0.0),3.0)*0.22;
o=vec4(uColor.rgb*(0.2+0.65*a+0.25*b)+vec3(rim),uColor.a);}`;
const COLORS={skin:[0.87,0.67,0.56],bone:[0.94,0.91,0.82]};
let gl=null,prog=null,U={},cv=null,gz=null,wired=false,S=null,tok=0,drawQ=false,lprog=null,LU={},lvao=null,lbuf=null,mode='3d';
const LVS=`#version 300 es
layout(location=0) in vec3 aPos;uniform mat4 uMVP;void main(){gl_Position=uMVP*vec4(aPos,1.0);}`;
const LFS=`#version 300 es
precision mediump float;uniform vec4 uColor;out vec4 o;void main(){o=uColor;}`;
function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error('shader: '+gl.getShaderInfoLog(s));return s;}
function initGL(){
  cv=$('vcanvas');gz=$('vgiz');
  gl=cv.getContext('webgl2',{antialias:true,alpha:false});
  if(!gl)throw new Error('WebGL2 is not available on this device');
  prog=gl.createProgram();gl.attachShader(prog,shader(gl.VERTEX_SHADER,VS));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error('link: '+gl.getProgramInfoLog(prog));
  U={mvp:gl.getUniformLocation(prog,'uMVP'),rot:gl.getUniformLocation(prog,'uRot'),col:gl.getUniformLocation(prog,'uColor')};
  lprog=gl.createProgram();gl.attachShader(lprog,shader(gl.VERTEX_SHADER,LVS));gl.attachShader(lprog,shader(gl.FRAGMENT_SHADER,LFS));gl.linkProgram(lprog);
  if(!gl.getProgramParameter(lprog,gl.LINK_STATUS))throw new Error('link: '+gl.getProgramInfoLog(lprog));
  LU={mvp:gl.getUniformLocation(lprog,'uMVP'),col:gl.getUniformLocation(lprog,'uColor')};
  lvao=gl.createVertexArray();gl.bindVertexArray(lvao);lbuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,lbuf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(6),gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.bindVertexArray(null);
}
function upload(m,c){
  const p=new Float32Array(m.pos.length);for(let i=0;i<p.length;i++)p[i]=m.pos[i]-c[i%3];
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const b1=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b1);gl.bufferData(gl.ARRAY_BUFFER,p,gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  const b2=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b2);gl.bufferData(gl.ARRAY_BUFFER,m.nrm,gl.STATIC_DRAW);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,0,0);
  const b3=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b3);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.idx,gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return{vao,bufs:[b1,b2,b3],n:m.idx.length,nt:m.nt};
}
function freeMeshes(){if(!S||!gl)return;for(const k of['skin','bone']){const m=S.mesh[k];if(m){gl.deleteVertexArray(m.vao);m.bufs.forEach(b=>gl.deleteBuffer(b));}}S.mesh={};}
const camM=(w,h)=>{const near=Math.max(S.dist-S.radius*1.6,S.dist*0.05),far=S.dist+S.radius*1.6;return viewProj(persp(FOV,w/h,near,far),S.R,S.dist,S.pan);};
function pick3d(cx,cy){
  if(!S||!S.radius||!S.center)return null;
  const r=cv.getBoundingClientRect(),w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return null;
  const inv=invert4(camM(w,h));if(!inv)return null;
  const x=(cx-r.left)/w*2-1,y=1-(cy-r.top)/h*2,n=unproject(inv,x,y,-1),f=unproject(inv,x,y,1),c=S.center;
  const o=[n[0]+c[0],n[1]+c[1],n[2]+c[2]],d=[f[0]-n[0],f[1]-n[1],f[2]-n[2]],l=Math.hypot(d[0],d[1],d[2]);if(!l)return null;
  d[0]/=l;d[1]/=l;d[2]/=l;
  let best=null;
  for(const[k,on,hu]of[['skin','sk-on','sk-hu'],['bone','bo-on','bo-hu']]){if(S.mesh[k]&&S.vols[k]&&$(on).checked){const t=rayHit(S.vols[k],o,d,+$(hu).value);if(t!=null&&(best==null||t<best))best=t;}}
  return best==null?null:[o[0]+d[0]*best,o[1]+d[1]*best,o[2]+d[2]*best];
}
function updLabel(){const e=$('vlabel');if(!e)return;const t=measLabel()||($('m3-on')&&$('m3-on').checked?'Tap the surface to place a point':'');e.textContent=t;e.hidden=!t;}
const requestDraw=()=>{if(!drawQ){drawQ=true;requestAnimationFrame(draw);}};
function drawMesh(it){gl.uniform4f(U.col,it.color[0],it.color[1],it.color[2],it.alpha);gl.bindVertexArray(it.m.vao);gl.drawElements(gl.TRIANGLES,it.m.n,gl.UNSIGNED_INT,0);}
function draw(){
  drawQ=false;if(!S||!gl||$('viewer').hidden||$('vwrap').hidden)return;
  if(gl.isContextLost()){stat('Graphics context lost: close and reopen the viewer.');return;}
  const dpr=Math.min(window.devicePixelRatio||1,2),w=Math.max(1,Math.round(cv.clientWidth*dpr)),h=Math.max(1,Math.round(cv.clientHeight*dpr));
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
  gl.viewport(0,0,w,h);gl.clearColor(0.043,0.07,0.125,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  if(S.radius){
    const M=camM(w,h);
    gl.useProgram(prog);gl.uniformMatrix4fv(U.mvp,false,new Float32Array(M));gl.uniformMatrix3fv(U.rot,false,rotColumnMajor(S.R));
    gl.enable(gl.DEPTH_TEST);
    const items=[];
    for(const[k,on,op]of[['bone','bo-on','bo-op'],['skin','sk-on','sk-op']]){const m=S.mesh[k];if(m&&$(on).checked)items.push({m,color:COLORS[k],alpha:$(op).value/100});}
    gl.disable(gl.BLEND);gl.depthMask(true);gl.disable(gl.CULL_FACE);
    for(const it of items)if(it.alpha>=0.99)drawMesh(it);
    const tr=items.filter(i=>i.alpha<0.99);
    if(tr.length){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);for(const it of tr)drawMesh(it);gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);}
    gl.bindVertexArray(null);
    const p=$('xh-on').checked&&S.center?getPoint():null;
    if(p){
      gl.useProgram(lprog);gl.uniformMatrix4fv(LU.mvp,false,new Float32Array(M));gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(lvao);
      const L=S.radius*0.45,q=[p[0]-S.center[0],p[1]-S.center[1],p[2]-S.center[2]],cols=[[1,0.35,0.35,1],[0.35,1,0.35,1],[0.4,0.65,1,1]];
      for(let a=0;a<3;a++){const w=new Float32Array([q[0],q[1],q[2],q[0],q[1],q[2]]);w[a]-=L;w[3+a]+=L;gl.bindBuffer(gl.ARRAY_BUFFER,lbuf);gl.bufferData(gl.ARRAY_BUFFER,w,gl.DYNAMIC_DRAW);gl.uniform4fv(LU.col,cols[a]);gl.drawArrays(gl.LINES,0,2);}
      gl.bindVertexArray(null);gl.enable(gl.DEPTH_TEST);
    }
  }
  const mm=getMeas();
  if(S.center&&S.radius&&(mm.ms.length||mm.pend.length)){
    gl.useProgram(lprog);gl.uniformMatrix4fv(LU.mvp,false,new Float32Array(camM(w,h)));gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(lvao);
    const c=S.center,Lc=S.radius*0.03,rel=p=>[p[0]-c[0],p[1]-c[1],p[2]-c[2]];
    const strip=(pts,col,closed)=>{const q=pts.map(rel);if(closed)q.push(q[0]);const a=new Float32Array(q.length*3);q.forEach((p,i)=>{a[i*3]=p[0];a[i*3+1]=p[1];a[i*3+2]=p[2];});gl.bindBuffer(gl.ARRAY_BUFFER,lbuf);gl.bufferData(gl.ARRAY_BUFFER,a,gl.DYNAMIC_DRAW);gl.uniform4fv(LU.col,col);gl.drawArrays(gl.LINE_STRIP,0,q.length);};
    const mark=(p,col)=>{const q=rel(p),a=new Float32Array([q[0]-Lc,q[1],q[2],q[0]+Lc,q[1],q[2],q[0],q[1]-Lc,q[2],q[0],q[1]+Lc,q[2],q[0],q[1],q[2]-Lc,q[0],q[1],q[2]+Lc]);gl.bindBuffer(gl.ARRAY_BUFFER,lbuf);gl.bufferData(gl.ARRAY_BUFFER,a,gl.DYNAMIC_DRAW);gl.uniform4fv(LU.col,col);gl.drawArrays(gl.LINES,0,6);};
    const done=[0.22,0.88,1,1],pending=[1,0.7,0.28,1];
    for(const m of mm.ms){if(m.t==='r')strip(m.pts,done,true);else if(m.t==='s'){strip(sampleSpline(m.pts,!!m.closed),done,false);for(const p of m.pts)mark(p,done);}else{strip(m.pts,done,false);for(const p of m.pts)mark(p,done);}}
    if(mm.pend.length){if(mm.pend.length>1)strip(mm.tool==='spline'?sampleSpline(mm.pend,false):mm.pend,pending,false);for(const p of mm.pend)mark(p,pending);}
    gl.bindVertexArray(null);gl.enable(gl.DEPTH_TEST);
  }
  gizmo();
}
function gizmo(){
  const g=gz.getContext('2d'),c=55,L=32,R=S.R;g.clearRect(0,0,110,110);g.font='bold 13px sans-serif';g.textAlign='center';g.textBaseline='middle';
  for(const[a,p,n,col]of[[[1,0,0],'L','R','#ff7b7b'],[[0,1,0],'P','A','#74dd74'],[[0,0,1],'S','I','#74aaff']]){
    const x=R[0]*a[0]+R[1]*a[1]+R[2]*a[2],y=R[3]*a[0]+R[4]*a[1]+R[5]*a[2];
    g.strokeStyle=col;g.fillStyle=col;g.lineWidth=2;g.beginPath();g.moveTo(c,c);g.lineTo(c+x*L,c-y*L);g.stroke();
    g.fillText(p,c+x*(L+11),c-y*(L+11));g.globalAlpha=0.35;g.fillText(n,c-x*(L+11),c+y*(L+11));g.globalAlpha=1;
  }
}
const stat=t=>{$('vstat').textContent=t;};
async function build(){
  const my=++tok;S.radius=0;freeMeshes();
  $('vrebuild').disabled=true;
  try{
    const res={},T={};
    for(const[k,hu,keepEl]of[['skin','sk-hu','sk-keep'],['bone','bo-hu',null]]){
      const vol=S.vols[k];if(!vol)continue;
      const iso=+$(hu).value;
      const opts=k==='skin'?{keep:$(keepEl).checked?'largest':'frac',minFrac:0.01,minTris:300}:{keep:'frac',minFrac:0.01,minTris:300};
      opts.smooth=Math.max(0,Math.min(20,Math.round(+$('sm').value||0)));
      if(k==='bone'&&res.skin&&res.skin.bbox&&$('bo-in').checked)opts.bounds=res.skin.bbox;
      res[k]=await extractSurface(vol,iso,{...opts,cancelled:()=>my!==tok,onProgress:(d,t)=>stat((k==='skin'?'Skin':'Bone')+' surface '+Math.round(100*d/t)+'%')});
      T[k]=res[k];
    }
    if(my!==tok)return;
    const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];let any=false;
    for(const k in res){const b=res[k].bbox;if(!b)continue;any=true;for(let i=0;i<3;i++){mn[i]=Math.min(mn[i],b.min[i]);mx[i]=Math.max(mx[i],b.max[i]);}}
    if(!any){stat('No surface found at these thresholds.');return;}
    const c=[0,1,2].map(i=>(mn[i]+mx[i])/2);S.center=c;
    S.radius=Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])/2;
    S.dist=S.radius/Math.tan(FOV/2)*1.15;S.pan=[0,0];
    for(const k in res)if(res[k].nt)S.mesh[k]=upload(res[k],c);
    const parts=[];
    for(const k in res)parts.push((k==='skin'?'Skin ':'Bone ')+Math.round(res[k].nt/1000)+'k tris'+(res[k].dropped.comps?' ('+res[k].dropped.comps+' small pieces removed)':''));
    stat(parts.join(' | '));
    requestDraw();
  }catch(e){if(e.message!=='cancelled')stat('Error: '+(e.message||e));}
  $('vrebuild').disabled=false;
}
function setMode(m){
  mode=m;const V=$('viewer'),vw=$('vwrap'),vp=$('vpanel');
  if(m==='3d'){
    vw.classList.remove('incell');V.insertBefore(vw,$('slwrap'));V.appendChild(vp);
    $('slwrap').hidden=true;$('slpanel').hidden=true;
  }else{
    $('slwrap').hidden=false;$('slpanel').hidden=false;
    $('cell3d').appendChild(vw);vw.classList.add('incell');$('d3body').appendChild(vp);
  }
  vw.hidden=false;vp.hidden=false;
  $('vmode').textContent=m==='3d'?'Slices':'3D';
  requestDraw();requestAnimationFrame(()=>{renderSlices();requestDraw();});
}
function wire(){
  if(wired)return;wired=true;
  $('vclose').onclick=()=>{$('viewer').hidden=true;};
  $('vmode').onclick=()=>setMode(mode==='3d'?'slices':'3d');
  $('vexpand').onclick=()=>setMode('3d');
  if(window.ResizeObserver)new ResizeObserver(()=>{if(mode==='slices'){requestDraw();renderSlices();}}).observe($('slgrid'));
  $('xh-on').oninput=requestDraw;
  setOnChange(()=>{requestDraw();updLabel();});
  $('m3-on').oninput=()=>{if($('m3-on').checked)setToolExt($('m3-tool').value);updLabel();requestDraw();};
  $('m3-tool').onchange=()=>{setToolExt($('m3-tool').value);updLabel();};
  $('m3-undo').onclick=undoMeas;$('m3-clear').onclick=clearMeas;$('m3-finish').onclick=finishSpline;
  for(const b of document.querySelectorAll('#vpresets button'))b.onclick=()=>{if(!S)return;S.R=presetR(b.dataset.v);S.pan=[0,0];if(S.radius)S.dist=S.radius/Math.tan(FOV/2)*1.15;requestDraw();};
  for(const id of['sk-on','sk-op','bo-on','bo-op'])$(id).oninput=requestDraw;
  $('vrebuild').onclick=()=>{if(S)build();};
  addEventListener('resize',requestDraw);
  const ptrs=new Map();let tap=null;
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,[e.clientX,e.clientY]);tap=($('m3-on').checked&&ptrs.size===1)?{id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}:null;});
  const up=e=>{
    if(tap&&tap.id===e.pointerId&&!tap.moved&&e.type==='pointerup'){const p=pick3d(e.clientX,e.clientY);if(p)addMeasPoint(p,$('m3-tool').value);else stat('No surface at that point');}
    if(tap&&tap.id===e.pointerId)tap=null;ptrs.delete(e.pointerId);};
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('pointermove',e=>{
    const old=ptrs.get(e.pointerId);if(!old||!S||!S.radius)return;
    const nw=[e.clientX,e.clientY];
    if(tap&&(ptrs.size>1||Math.hypot(nw[0]-tap.x,nw[1]-tap.y)>8))tap.moved=true;
    if(ptrs.size===1){S.R=rotateR(S.R,(nw[0]-old[0])*0.008,(nw[1]-old[1])*0.008);}
    else if(ptrs.size===2){
      const other=[...ptrs.entries()].find(([id])=>id!==e.pointerId)[1];
      const d0=Math.hypot(old[0]-other[0],old[1]-other[1]),d1=Math.hypot(nw[0]-other[0],nw[1]-other[1]);
      if(d0>1&&d1>1)S.dist=Math.min(S.radius*20,Math.max(S.radius*0.3,S.dist*d0/d1));
      const k=2*S.dist*Math.tan(FOV/2)/Math.max(1,cv.clientHeight)/2;
      S.pan=[S.pan[0]+(nw[0]-old[0])*k,S.pan[1]-(nw[1]-old[1])*k];
    }
    ptrs.set(e.pointerId,nw);requestDraw();
  });
  cv.addEventListener('wheel',e=>{if(!S||!S.radius)return;e.preventDefault();S.dist=Math.min(S.radius*20,Math.max(S.radius*0.3,S.dist*Math.exp(e.deltaY*0.001)));requestDraw();},{passive:false});
}
export async function openViewer(skinVol,boneVol){
  $('viewer').hidden=false;
  try{
    if(!gl)initGL();
    wire();
    if(S&&S.vols.skin===skinVol&&S.vols.bone===boneVol&&S.radius){requestDraw();return;}
    freeMeshes();tok++;
    S={vols:{skin:skinVol,bone:boneVol},mesh:{},R:presetR('anterior'),pan:[0,0],dist:1,radius:0};
    $('sk-on').disabled=$('sk-op').disabled=$('sk-hu').disabled=$('sk-keep').disabled=!skinVol;
    $('bo-on').disabled=$('bo-op').disabled=$('bo-hu').disabled=$('bo-in').disabled=!boneVol;
    initSlices(S.vols);setMode('3d');
    requestDraw();
    await build();
  }catch(e){stat('Error: '+(e.message||e));}
}
export function disposeViewer(){
  tok++;
  if(S&&gl)freeMeshes();
  S=null;clearSlices();
  const v=$('viewer');if(v)v.hidden=true;
}
