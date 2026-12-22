export const PRESETS={anterior:{e:[0,-1,0],u:[0,0,1]},posterior:{e:[0,1,0],u:[0,0,1]},left:{e:[1,0,0],u:[0,0,1]},right:{e:[-1,0,0],u:[0,0,1]},superior:{e:[0,0,1],u:[0,-1,0]},inferior:{e:[0,0,-1],u:[0,-1,0]}};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l];};
export function presetR(name){const{e,u}=PRESETS[name];const x=norm(cross(u,e)),y=cross(e,x);return[...x,...y,...e];}
export function mul3(A,B){const o=new Array(9);for(let r=0;r<3;r++)for(let c=0;c<3;c++)o[r*3+c]=A[r*3]*B[c]+A[r*3+1]*B[3+c]+A[r*3+2]*B[6+c];return o;}
export function orthonorm(R){const x=norm(R.slice(0,3));let y=R.slice(3,6);const d=dot(x,y);y=norm([y[0]-d*x[0],y[1]-d*x[1],y[2]-d*x[2]]);return[...x,...y,...cross(x,y)];}
export function rotateR(R,aboutY,aboutX){
  const cy=Math.cos(aboutY),sy=Math.sin(aboutY),cx=Math.cos(aboutX),sx=Math.sin(aboutX);
  const Ry=[cy,0,sy,0,1,0,-sy,0,cy],Rx=[1,0,0,0,cx,-sx,0,sx,cx];
  return orthonorm(mul3(Rx,mul3(Ry,R)));
}
export function persp(fovy,aspect,n,f){const t=1/Math.tan(fovy/2);return[t/aspect,0,0,0,0,t,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0];}
export function mul4(A,B){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=A[k*4+r]*B[c*4+k];o[c*4+r]=s;}return o;}
export function viewProj(P,R,dist,pan){
  const V=[R[0],R[3],R[6],0,R[1],R[4],R[7],0,R[2],R[5],R[8],0,pan[0],pan[1],-dist,1];
  return mul4(P,V);
}
export function project(M,p){
  const x=M[0]*p[0]+M[4]*p[1]+M[8]*p[2]+M[12],y=M[1]*p[0]+M[5]*p[1]+M[9]*p[2]+M[13],w=M[3]*p[0]+M[7]*p[1]+M[11]*p[2]+M[15];
  return[x/w,y/w];
}
export const rotColumnMajor=R=>new Float32Array([R[0],R[3],R[6],R[1],R[4],R[7],R[2],R[5],R[8]]);
export function invert4(a){
  const a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7],a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  let det=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;if(!det)return null;det=1/det;
  return[(a11*b11-a12*b10+a13*b09)*det,(a02*b10-a01*b11-a03*b09)*det,(a31*b05-a32*b04+a33*b03)*det,(a22*b04-a21*b05-a23*b03)*det,
  (a12*b08-a10*b11-a13*b07)*det,(a00*b11-a02*b08+a03*b07)*det,(a32*b02-a30*b05-a33*b01)*det,(a20*b05-a22*b02+a23*b01)*det,
  (a10*b10-a11*b08+a13*b06)*det,(a01*b08-a00*b10-a03*b06)*det,(a30*b04-a31*b02+a33*b00)*det,(a21*b02-a20*b04-a23*b00)*det,
  (a11*b07-a10*b09-a12*b06)*det,(a00*b09-a01*b07+a02*b06)*det,(a31*b01-a30*b03-a32*b00)*det,(a20*b03-a21*b01+a22*b00)*det];
}
export function unproject(m,x,y,z){const X=m[0]*x+m[4]*y+m[8]*z+m[12],Y=m[1]*x+m[5]*y+m[9]*z+m[13],Z=m[2]*x+m[6]*y+m[10]*z+m[14],W=m[3]*x+m[7]*y+m[11]*z+m[15];return[X/W,Y/W,Z/W];}
