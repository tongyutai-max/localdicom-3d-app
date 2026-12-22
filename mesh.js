const tick=()=>new Promise(r=>setTimeout(r,0));
const OOB=-32768;
const EA=[0,2,4,6,0,1,4,5,0,1,2,3],EB=[1,3,5,7,2,3,6,7,4,5,6,7];
const CX=[0,1,0,1,0,1,0,1],CY=[0,0,1,1,0,0,1,1],CZ=[0,0,0,0,1,1,1,1];
function grow(a,need){if(a.length>=need)return a;const b=new a.constructor(Math.max(need,a.length*2));b.set(a);return b;}
export async function extractSurface(vol,iso,{onProgress=()=>{},keep='all',minFrac=0.01,minTris=200,bounds=null,smooth=0,cancelled=()=>false}={}){
  const[nx,ny,nz]=vol.dims,X=nx+2,Y=ny+2,Z=nz+2,XY=X*Y;
  let f=new Int16Array(XY*Z).fill(OOB);
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++){const row=(k*ny+j)*nx;f.set(vol.data.subarray(row,row+nx),((k+1)*Y+(j+1))*X+1);}
  const off=[0,1,X,X+1,XY,XY+1,XY+X,XY+X+1],CW=X-1,CH=Y-1,layerSize=CW*CH;
  let vp=new Float32Array(3*50000),nv=0,ix=new Uint32Array(3*100000),ni=0;
  let prev=new Int32Array(layerSize).fill(-1),cur=new Int32Array(layerSize).fill(-1);
  const inside=new Uint8Array(8),val=new Int32Array(8);
  const quad=(a,b,c,d)=>{
    if(ni+6>ix.length)ix=grow(ix,ni+6);
    ix[ni++]=a;ix[ni++]=b;ix[ni++]=c;ix[ni++]=a;ix[ni++]=c;ix[ni++]=d;
  };
  for(let k=0;k<Z;k++){
    if(cancelled())throw new Error('cancelled');
    if(k<=Z-2){
      cur.fill(-1);
      for(let j=0;j<=Y-2;j++){
        let b=(k*Y+j)*X;
        for(let i=0;i<=X-2;i++,b++){
          let mask=0;
          for(let c=0;c<8;c++){const v=f[b+off[c]];val[c]=v;if(v>=iso){inside[c]=1;mask|=1<<c;}else inside[c]=0;}
          if(mask===0||mask===255)continue;
          let sx=0,sy=0,sz=0,cnt=0;
          for(let e=0;e<12;e++){
            const a=EA[e],c2=EB[e];
            if(inside[a]===inside[c2])continue;
            let t=0.5;
            if(val[a]!==OOB&&val[c2]!==OOB){const da=val[a]-iso,db=val[c2]-iso;t=da/(da-db);}
            sx+=CX[a]+t*(CX[c2]-CX[a]);sy+=CY[a]+t*(CY[c2]-CY[a]);sz+=CZ[a]+t*(CZ[c2]-CZ[a]);cnt++;
          }
          if(nv*3+3>vp.length)vp=grow(vp,nv*3+3);
          vp[nv*3]=i+sx/cnt;vp[nv*3+1]=j+sy/cnt;vp[nv*3+2]=k+sz/cnt;
          cur[j*CW+i]=nv++;
        }
      }
      for(let j=1;j<=Y-2;j++){
        let g=(k*Y+j)*X+1;
        for(let i=1;i<=X-2;i++,g++){
          const in0=f[g]>=iso;
          if((f[g+1]>=iso)!==in0&&k>=1){
            const A=prev[(j-1)*CW+i],B=prev[j*CW+i],C=cur[j*CW+i],D=cur[(j-1)*CW+i];
            if(in0)quad(A,B,C,D);else quad(A,D,C,B);
          }
          if((f[g+X]>=iso)!==in0&&k>=1){
            const A=prev[j*CW+i-1],B=cur[j*CW+i-1],C=cur[j*CW+i],D=prev[j*CW+i];
            if(in0)quad(A,B,C,D);else quad(A,D,C,B);
          }
          if((f[g+XY]>=iso)!==in0){
            const A=cur[(j-1)*CW+i-1],B=cur[(j-1)*CW+i],C=cur[j*CW+i],D=cur[j*CW+i-1];
            if(in0)quad(A,B,C,D);else quad(A,D,C,B);
          }
        }
      }
    }
    const t=prev;prev=cur;cur=t;
    if(k%12===0){onProgress(k,Z);await tick();}
  }
  const nt=ni/3;
  const[sx,sy,sz]=vol.spacing,AX=vol.axes.x,AY=vol.axes.y,AZ=vol.axes.z,O=vol.origin;
  if(!nt)return{pos:new Float32Array(0),nrm:new Float32Array(0),idx:new Uint32Array(0),nv:0,nt:0,bbox:null,dropped:{comps:0,tris:0},comps:0};
  const parent=new Int32Array(nv);for(let i=0;i<nv;i++)parent[i]=i;
  const find=a=>{while(parent[a]!==a){parent[a]=parent[parent[a]];a=parent[a];}return a;};
  for(let t2=0;t2<nt;t2++){const a=find(ix[3*t2]),b=find(ix[3*t2+1]),c=find(ix[3*t2+2]);if(a!==b)parent[b]=a;const r=find(a);if(r!==find(c))parent[find(c)]=r;}
  const cnts=new Map();
  for(let t2=0;t2<nt;t2++){const r=find(ix[3*t2]);cnts.set(r,(cnts.get(r)||0)+1);}
  let maxC=0;for(const c of cnts.values())if(c>maxC)maxC=c;
  const thr=keep==='largest'?maxC:(keep==='frac'?Math.max(minTris,minFrac*maxC):0);
  let cen=null;
  if(bounds){
    cen=new Map();
    for(let v=0;v<nv;v++){
      const r=find(v);if(!cnts.has(r))continue;
      const ox=(vp[3*v]-1)*sx,oy=(vp[3*v+1]-1)*sy,oz=(vp[3*v+2]-1)*sz;
      let e=cen.get(r);if(!e){e=[0,0,0,0];cen.set(r,e);}
      for(let m=0;m<3;m++)e[m]+=O[m]+AX[m]*ox+AY[m]*oy+AZ[m]*oz;
      e[3]++;
    }
  }
  const inB=r=>{if(!cen)return true;const e=cen.get(r);if(!e)return false;for(let m=0;m<3;m++){const c=e[m]/e[3];if(c<bounds.min[m]||c>bounds.max[m])return false;}return true;};
  const keepRoot=new Set();let kt=0;
  for(const[r,c]of cnts)if(c>=thr&&inB(r)){keepRoot.add(r);kt+=c;}
  const remap=new Int32Array(nv).fill(-1);let nvo=0;
  const outIdx=new Uint32Array(kt*3);let oi=0;
  for(let t2=0;t2<nt;t2++){
    if(!keepRoot.has(find(ix[3*t2])))continue;
    for(let q=0;q<3;q++){const v=ix[3*t2+q];if(remap[v]<0)remap[v]=nvo++;outIdx[oi++]=remap[v];}
  }
  const pos=new Float32Array(nvo*3),nrm=new Float32Array(nvo*3);
  const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  for(let v=0;v<nv;v++){
    const o=remap[v];if(o<0)continue;
    const x=vp[3*v],y=vp[3*v+1],z=vp[3*v+2];
    const ox=(x-1)*sx,oy=(y-1)*sy,oz=(z-1)*sz;
    for(let m=0;m<3;m++){const p=O[m]+AX[m]*ox+AY[m]*oy+AZ[m]*oz;pos[3*o+m]=p;if(p<mn[m])mn[m]=p;if(p>mx[m])mx[m]=p;}
    const gi=Math.min(X-2,Math.max(1,Math.round(x))),gj=Math.min(Y-2,Math.max(1,Math.round(y))),gk=Math.min(Z-2,Math.max(1,Math.round(z)));
    const id=(gk*Y+gj)*X+gi;
    const gx=(f[id+1]-f[id-1])/(2*sx),gy=(f[id+X]-f[id-X])/(2*sy),gz=(f[id+XY]-f[id-XY])/(2*sz);
    let nxv=-(AX[0]*gx+AY[0]*gy+AZ[0]*gz),nyv=-(AX[1]*gx+AY[1]*gy+AZ[1]*gz),nzv=-(AX[2]*gx+AY[2]*gy+AZ[2]*gz);
    const l=Math.hypot(nxv,nyv,nzv)||1;
    nrm[3*o]=nxv/l;nrm[3*o+1]=nyv/l;nrm[3*o+2]=nzv/l;
  }
  f=null;
  if(smooth>0&&nvo>0){
    const acc=new Float32Array(nvo*3),cn=new Uint16Array(nvo);
    for(let t2=0;t2<kt;t2++){const a=outIdx[3*t2],b=outIdx[3*t2+1],c=outIdx[3*t2+2];cn[a]+=2;cn[b]+=2;cn[c]+=2;}
    const step=lam=>{
      acc.fill(0);
      for(let t2=0;t2<kt;t2++){
        const a=3*outIdx[3*t2],b=3*outIdx[3*t2+1],c=3*outIdx[3*t2+2];
        for(let q=0;q<3;q++){acc[a+q]+=pos[b+q]+pos[c+q];acc[b+q]+=pos[a+q]+pos[c+q];acc[c+q]+=pos[a+q]+pos[b+q];}
      }
      for(let v=0;v<nvo;v++){const k=cn[v]||1;for(let q=0;q<3;q++)pos[3*v+q]+=lam*(acc[3*v+q]/k-pos[3*v+q]);}
    };
    for(let i=0;i<smooth;i++){step(0.5);step(-0.53);if(i%3===2)await tick();}
    nrm.fill(0);
    for(let t2=0;t2<kt;t2++){
      const a=3*outIdx[3*t2],b=3*outIdx[3*t2+1],c=3*outIdx[3*t2+2];
      const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],wx=pos[c]-pos[a],wy=pos[c+1]-pos[a+1],wz=pos[c+2]-pos[a+2];
      const nx2=uy*wz-uz*wy,ny2=uz*wx-ux*wz,nz2=ux*wy-uy*wx;
      for(const i of[a,b,c]){nrm[i]+=nx2;nrm[i+1]+=ny2;nrm[i+2]+=nz2;}
    }
    for(let v=0;v<nvo;v++){const l=Math.hypot(nrm[3*v],nrm[3*v+1],nrm[3*v+2])||1;nrm[3*v]/=l;nrm[3*v+1]/=l;nrm[3*v+2]/=l;}
    mn[0]=mn[1]=mn[2]=1e9;mx[0]=mx[1]=mx[2]=-1e9;
    for(let v=0;v<nvo;v++)for(let q=0;q<3;q++){const p=pos[3*v+q];if(p<mn[q])mn[q]=p;if(p>mx[q])mx[q]=p;}
  }
  return{pos,nrm,idx:outIdx,nv:nvo,nt:kt,bbox:{min:mn,max:mx},comps:keepRoot.size,dropped:{comps:cnts.size-keepRoot.size,tris:nt-kt}};
}
