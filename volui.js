import{buildVolume}from'./volume.js';
import{openViewer,disposeViewer}from'./viewer.js';
const $=id=>document.getElementById(id);
const LAB=[['R','L'],['A','P'],['I','S']];
const lab=v=>{let a=0;for(let m=1;m<3;m++)if(Math.abs(v[m])>Math.abs(v[a]))a=m;return LAB[a][v[a]>=0?1:0];};
let vols=null,busy=false;
const msg=t=>{$('vout').textContent=t;};
export function clearVolumes(){disposeViewer();$('open3d').hidden=true;vols=null;$('views').replaceChildren();$('vout').textContent='';$('pos').hidden=true;}
function plane(vol,kind,f){
  const[nx,ny,nz]=vol.dims,[sx,sy,sz]=vol.spacing,D=vol.data,A=vol.axes;
  let w,h,pw,ph,get,hl,vl,down;
  if(kind==='axial'){const k=Math.round(f*(nz-1));w=nx;h=ny;pw=sx;ph=sy;get=(a,b)=>D[(k*ny+b)*nx+a];hl=lab(A.x);vl=lab(A.y);down=true;}
  else if(kind==='coronal'){const j=Math.round(f*(ny-1));w=nx;h=nz;pw=sx;ph=sz;get=(a,b)=>D[((nz-1-b)*ny+j)*nx+a];hl=lab(A.x);vl=lab(A.z);down=false;}
  else{const i=Math.round(f*(nx-1));w=ny;h=nz;pw=sy;ph=sz;get=(a,b)=>D[((nz-1-b)*ny+a)*nx+i];hl=lab(A.y);vl=lab(A.z);down=false;}
  const sc=104/Math.max(w*pw,h*ph),cw=Math.max(1,Math.round(w*pw*sc)),ch=Math.max(1,Math.round(h*ph*sc));
  const cv=document.createElement('canvas');cv.width=cw;cv.height=ch;
  const ctx=cv.getContext('2d'),img=ctx.createImageData(cw,ch),lo=300-750,ww=1500;
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
    let g=Math.round(255*(get(Math.min(w-1,Math.floor(x/cw*w)),Math.min(h-1,Math.floor(y/ch*h)))-lo)/ww);g=g<0?0:g>255?255:g;
    const k=(y*cw+x)*4;img.data[k]=img.data[k+1]=img.data[k+2]=g;img.data[k+3]=255;
  }
  ctx.putImageData(img,0,0);ctx.fillStyle='#ffd54a';ctx.font='11px sans-serif';
  ctx.fillText(hl+'\u2192',cw-18,ch/2);ctx.fillText(vl+(down?'\u2193':'\u2191'),cw/2-8,down?ch-3:11);
  return cv;
}
function redraw(){
  const f=$('pos').value/100,box=$('views');box.replaceChildren();
  for(const e of vols){
    const t=document.createElement('div');t.className='m';t.textContent=e.title;box.append(t);
    const row=document.createElement('div');row.className='vrow';
    for(const k of['axial','coronal','sagittal'])row.append(plane(e.v,k,f));
    box.append(row);
  }
}
export function setupVolumeUI(getSt){
  $('pos').oninput=()=>{if(vols)redraw();};
  $('build').onclick=async()=>{
    if(busy)return;const st=getSt(),sel=st.sel;
    if(sel.skin==null&&sel.bone==null){msg('Pick a skin or bone series first.');return;}
    busy=true;$('build').disabled=true;$('open3d').hidden=true;vols=null;$('views').replaceChildren();
    try{
      const ids=[...new Set([sel.skin,sel.bone].filter(x=>x!=null))],out=[];
      for(const id of ids){
        const s=st.r.series[id],t0=performance.now();
        const v=await buildVolume(s,{quality:$('q').value,onProgress:(d,t)=>msg('Series #'+(s.num??id)+': slice '+d+' / '+t)});
        const rl=['skin','bone'].filter(r=>sel[r]===id),roles=rl.join('+');
        out.push({v,rl,title:roles+' <- #'+(s.num??id)+' '+(s.desc||'')+' | '+v.dims.join('x')+' voxels | '+v.spacing.map(x=>x.toFixed(2)).join('x')+' mm | '+v.mb+' MB | HU '+v.huRange.join('..')+' | '+((performance.now()-t0)/1000).toFixed(1)+' s'+(v.notes.length?' | '+v.notes.join('; '):'')});
      }
      vols=out;msg('Volume ready. Check the letters: they show the patient direction in which each image axis increases.');
      $('pos').hidden=false;redraw();
      const sv=out.find(e=>e.rl.includes('skin')),bv=out.find(e=>e.rl.includes('bone'));
      $('open3d').hidden=false;$('open3d').onclick=()=>openViewer(sv?sv.v:null,bv?bv.v:null);
    }catch(e){msg('Error: '+(e.message||e));}
    busy=false;$('build').disabled=false;
  };
}
