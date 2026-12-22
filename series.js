import{DECODABLE}from'./pixels.js';
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const median=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
export function groupSeries(items){
  const map=new Map();
  for(const it of items){const k=it.h.seriesUID+'|'+(it.h.iop||[]).map(v=>v.toFixed(3)).join(',')+'|'+it.h.rows+'x'+it.h.cols;if(!map.has(k))map.set(k,[]);map.get(k).push(it);}
  const perUID={};for(const arr of map.values()){const u=arr[0].h.seriesUID;perUID[u]=(perUID[u]||0)+1;}
  const out=[];
  for(const[uid,arr]of map){
    const h0=arr[0].h;let normal=null;
    if(h0.iop&&h0.iop.length>=6){const c=cross(h0.iop.slice(0,3),h0.iop.slice(3,6)),l=Math.hypot(...c);if(l>0.5)normal=c.map(v=>v/l);}
    const hasPos=!!normal&&arr.every(a=>a.h.ipp&&a.h.ipp.length>=3);
    arr.forEach(a=>{a.pos=hasPos?dot(a.h.ipp,normal):(a.h.instanceNumber||0);});
    arr.sort((a,b)=>(a.pos-b.pos)||((a.h.instanceNumber||0)-(b.h.instanceNumber||0)));
    const diffs=[];for(let i=1;i<arr.length;i++)diffs.push(arr[i].pos-arr[i-1].pos);
    const step=hasPos?median(diffs.filter(d=>d>1e-3)):null;
    const flags=[];
    if(!hasPos)flags.push('no position data');
    if(step){const gaps=diffs.filter(d=>d>1.5*step).length,dup=diffs.filter(d=>d<=1e-3).length;
      if(gaps)flags.push(gaps+' gap(s) in slice spacing');if(dup)flags.push(dup+' duplicate position(s)');}
    if(perUID[h0.seriesUID]>1)flags.push('split: other images with this series ID have a different orientation or size');
    flags.push('info: '+arr.length+' images, iop '+(h0.iop||[]).map(v=>+v.toFixed(2)).join(',')+', series code v0.3.3');
    if((h0.imageType||[]).some(t=>/LOCALIZER/i.test(t)))flags.push('localizer');
    if(arr.some(a=>a.h.compressed&&!DECODABLE.has(a.h.transferSyntax)))flags.push('compressed ('+h0.transferSyntax+'), decoder not yet available');
    if(arr.some(a=>(a.h.frames||1)>1))flags.push('multi-frame, not supported yet');
    if(new Set(arr.map(a=>a.h.rows+'x'+a.h.cols)).size>1)flags.push('mixed image sizes');
    const ax=normal?normal.map(Math.abs):null;
    const orient=ax?['sagittal','coronal','axial'][ax.indexOf(Math.max(...ax))]:'unknown';
    out.push({uid,studyUID:h0.studyUID||'',num:h0.seriesNumber,desc:h0.seriesDesc||'',modality:h0.modality||'?',bodyPart:h0.bodyPart||'',
      n:arr.length,thick:median(arr.map(a=>a.h.sliceThickness).filter(v=>v!=null)),step,rows:h0.rows,cols:h0.cols,
      px:h0.pixelSpacing&&h0.pixelSpacing[0],kernel:h0.kernel||'',orient,contrast:arr.some(a=>a.h.contrastAgent)?'agent tagged':'not tagged',
      flags,compressed:arr.some(a=>a.h.compressed&&!DECODABLE.has(a.h.transferSyntax)),codec:arr.some(a=>a.h.compressed&&DECODABLE.has(a.h.transferSyntax))?'JPEG Lossless':'',multiframe:arr.some(a=>(a.h.frames||1)>1),localizer:flags.includes('localizer'),
      zrange:hasPos?[arr[0].pos,arr[arr.length-1].pos]:null,forUID:h0.forUID||'',slices:arr});
  }
  out.sort((a,b)=>(a.studyUID<b.studyUID?-1:a.studyUID>b.studyUID?1:0)||((a.num||0)-(b.num||0))||(b.n-a.n));
  out.forEach((s,i)=>{s.id=i;s.hidden=s.localizer||!['CT','MR'].includes(s.modality)||s.n<5;});
  return out;
}
const SHARP=/bone|sharp|^b[4-9]\d|^h[4-9]\d|^fc[3-9]|^i[4-9]\d/i,SOFT=/soft|standard|^b[1-3]\d|^h[1-3]\d|^fc[0-2]|^i[1-3]\d/i;
export function autoPick(list){
  let c=list.filter(s=>s.modality==='CT'&&s.orient==='axial'&&s.n>=20&&!s.hidden&&!s.multiframe);
  const ok=c.filter(s=>!s.compressed);if(ok.length)c=ok;
  const rank=a=>[...a].sort((x,y)=>((x.thick||99)-(y.thick||99))||(y.n-x.n))[0];
  const pick=re=>{const m=c.filter(s=>re.test(s.kernel));return rank(m.length?m:c);};
  return{skin:c.length?pick(SOFT).id:null,bone:c.length?pick(SHARP).id:null};
}
