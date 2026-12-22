export const QUALITY={low:[192,8e6],med:[320,32e6],high:[512,1e8]};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const tick=()=>new Promise(r=>setTimeout(r,0));
function plan(rows,cols,sx,sy,step,extent,maxDim,maxVox){
  for(let f=1;f<=32;f++){
    const nx=Math.ceil(cols/f),ny=Math.ceil(rows/f),ref=(sx+sy)*f/2;
    let dz,k=1;
    if(step>=ref){k=Math.min(4,Math.max(1,Math.round(step/ref)));dz=step/k;}else dz=Math.max(step,ref);
    const nz=Math.floor(extent/dz+1e-6)+1;
    if(Math.max(nx,ny)<=maxDim&&nx*ny*nz<=maxVox)return{f,nx,ny,nz,dz,k};
  }
  throw new Error('series too large for this quality setting');
}
async function decode(sl,f,nx,ny){
  const h=sl.h,buf=await sl.entry.full(),B=h.bitsAllocated/8,cnt=h.rows*h.cols;
  if(buf.byteLength<h.pixelOffset+cnt*B)throw new Error('truncated pixel data');
  const raw=buf.slice(h.pixelOffset,h.pixelOffset+cnt*B);
  const a=B===1?new Uint8Array(raw):(h.pixelRep?new Int16Array(raw):new Uint16Array(raw));
  const sc=h.slope||1,ic=h.intercept||0,out=new Int16Array(nx*ny);
  for(let j=0;j<ny;j++){
    const y0=j*f,y1=Math.min(y0+f,h.rows);
    for(let i=0;i<nx;i++){
      const x0=i*f,x1=Math.min(x0+f,h.cols);let s=0;
      for(let y=y0;y<y1;y++){const r=y*h.cols;for(let x=x0;x<x1;x++)s+=a[r+x];}
      const v=Math.round(s/((y1-y0)*(x1-x0))*sc+ic);
      out[j*nx+i]=v>32767?32767:v<-32768?-32768:v;
    }
  }
  return out;
}
export async function buildVolume(series,{quality='med',maxDim,maxVox,onProgress=()=>{},cancelled=()=>false}={}){
  if(!series.zrange)throw new Error('series has no position data');
  if(series.compressed)throw new Error('compressed series: decoder not available yet');
  if(series.multiframe)throw new Error('multi-frame series not supported yet');
  const h0=series.slices[0].h;
  if(h0.samples!==1||![8,16].includes(h0.bitsAllocated))throw new Error('only single-channel 8/16-bit images supported');
  const use=[];
  for(const s of series.slices){if(!use.length||s.pos-use[use.length-1].pos>1e-3)use.push(s);}
  if(use.length<2)throw new Error('need at least 2 distinct slice positions');
  const pos=use.map(s=>s.pos),pos0=pos[0],extent=pos[pos.length-1]-pos0;
  const step=series.step||extent/(use.length-1);
  const ps=h0.pixelSpacing||[1,1],sy=ps[0],sx=ps[1];
  const q=QUALITY[quality]||QUALITY.med;
  const P=plan(h0.rows,h0.cols,sx,sy,step,extent,maxDim||q[0],maxVox||q[1]);
  const{f,nx,ny,nz,dz}=P,plane=nx*ny,data=new Int16Array(plane*nz);
  let k=0,prev=null,prevPos=0;
  for(let s=0;s<use.length;s++){
    if(cancelled())throw new Error('cancelled');
    const ds=await decode(use[s],f,nx,ny),p=pos[s];
    if(s===0){data.set(ds,0);k=1;}
    else{
      while(k<nz&&pos0+k*dz<=p+1e-6){
        let t=(pos0+k*dz-prevPos)/(p-prevPos);t=t<0?0:t>1?1:t;
        const o=k*plane;for(let q2=0;q2<plane;q2++)data[o+q2]=Math.round(prev[q2]+(ds[q2]-prev[q2])*t);
        k++;
      }
    }
    prev=ds;prevPos=p;
    onProgress(s+1,use.length);await tick();
  }
  for(;k<nz;k++)data.set(prev,k*plane);
  let mn=32767,mx=-32768;for(let i=0;i<data.length;i+=3){const v=data[i];if(v<mn)mn=v;if(v>mx)mx=v;}
  const r=h0.iop.slice(0,3),c=h0.iop.slice(3,6),cr=cross(r,c),l=Math.hypot(...cr),n=cr.map(v=>v/l);
  const ip=use[0].h.ipp,vx=sx*f,vy=sy*f,o=(f-1)/2;
  const origin=[0,1,2].map(a=>ip[a]+r[a]*sx*o+c[a]*sy*o);
  const notes=[];
  if(f>1)notes.push('in-plane downsampled x'+f);
  if(P.k>1)notes.push('z interpolated x'+P.k);
  if(step>3)notes.push('coarse z ('+step.toFixed(1)+' mm): surfaces will show stepping');
  if(series.flags.some(x=>/gap/.test(x)))notes.push('slice gaps were interpolated across');
  return{data,dims:[nx,ny,nz],spacing:[vx,vy,dz],origin,axes:{x:r,y:c,z:n},huRange:[mn,mx],notes,
    mb:+(data.byteLength/1048576).toFixed(1),source:series.id};
}
export function voxelToPatient(v,i,j,k){
  const[a,b,c]=[i*v.spacing[0],j*v.spacing[1],k*v.spacing[2]];
  return[0,1,2].map(m=>v.origin[m]+v.axes.x[m]*a+v.axes.y[m]*b+v.axes.z[m]*c);
}
