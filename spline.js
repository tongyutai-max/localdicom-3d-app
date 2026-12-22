const d3=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
function seg(p0,p1,p2,p3,n,out){
  const k=(a,b)=>Math.sqrt(Math.max(d3(a,b),1e-6));
  const t0=0,t1=t0+k(p0,p1),t2=t1+k(p1,p2),t3=t2+k(p2,p3);
  for(let i=0;i<n;i++){
    const t=t1+(t2-t1)*i/n;
    const a1=lerp(p0,p1,(t-t0)/(t1-t0)),a2=lerp(p1,p2,(t-t1)/(t2-t1)),a3=lerp(p2,p3,(t-t2)/(t3-t2));
    const b1=lerp(a1,a2,(t-t0)/(t2-t0)),b2=lerp(a2,a3,(t-t1)/(t3-t1));
    out.push(lerp(b1,b2,(t-t1)/(t2-t1)));
  }
}
export function sampleSpline(pts,closed,n=12){
  const m=pts.length;if(m<2)return pts.slice();
  if(m===2)return[pts[0],pts[1]];
  const out=[];
  if(closed&&m>=3){
    for(let i=0;i<m;i++)seg(pts[(i+m-1)%m],pts[i],pts[(i+1)%m],pts[(i+2)%m],n,out);
    out.push(pts[0].slice());return out;
  }
  const ex=(a,b)=>[2*a[0]-b[0],2*a[1]-b[1],2*a[2]-b[2]];
  const q=[ex(pts[0],pts[1]),...pts,ex(pts[m-1],pts[m-2])];
  for(let i=0;i<m-1;i++)seg(q[i],q[i+1],q[i+2],q[i+3],n,out);
  out.push(pts[m-1].slice());return out;
}
export function curveLen(c){let s=0;for(let i=1;i<c.length;i++)s+=d3(c[i-1],c[i]);return s;}
