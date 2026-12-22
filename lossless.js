const SOF_BAD=m=>m>=0xC0&&m<=0xCF&&m!==0xC3&&m!==0xC4&&m!==0xC8&&m!==0xCC;
function makeTable(counts,syms){
  const mincode=new Int32Array(18),maxcode=new Int32Array(18).fill(-1),valptr=new Int32Array(18),fast=new Uint16Array(1024),S=Uint8Array.from(syms);
  let code=0,k=0;
  for(let l=1;l<=16;l++){
    const c=counts[l-1];valptr[l]=k;mincode[l]=code;
    if(l<=10)for(let i=0;i<c;i++){const base=(code+i)<<(10-l),sp=1<<(10-l);for(let j=0;j<sp;j++)fast[base+j]=(l<<8)|S[k+i];}
    code+=c;k+=c;maxcode[l]=c?code-1:-1;code<<=1;
  }
  return{mincode,maxcode,valptr,fast,syms:S};
}
export function decodeLossless(u8){
  const n=u8.length;
  if(n<4||u8[0]!==0xFF||u8[1]!==0xD8)throw new Error('JPEG: missing SOI');
  let p=2,frame=null,ri=0;const tables={};
  while(p<n){
    if(u8[p]!==0xFF){p++;continue;}
    const m=u8[p+1];
    if(m===0xFF){p++;continue;}
    p+=2;
    if(m===0xD8||m===0x01||m===0x00||(m>=0xD0&&m<=0xD7))continue;
    if(m===0xD9)break;
    const end=p+((u8[p]<<8)|u8[p+1]);
    if(end>n)throw new Error('JPEG: truncated segment');
    if(m===0xC4){
      let q=p+2;
      while(q<end){
        const th=u8[q]&15;q++;
        const counts=u8.subarray(q,q+16);q+=16;let tot=0;for(let i=0;i<16;i++)tot+=counts[i];
        tables[th]=makeTable(counts,u8.subarray(q,q+tot));q+=tot;
      }
    }else if(m===0xC3){
      frame={P:u8[p+2],H:(u8[p+3]<<8)|u8[p+4],W:(u8[p+5]<<8)|u8[p+6],Nf:u8[p+7]};
      if(frame.Nf!==1)throw new Error('JPEG Lossless: only single-component images supported');
      if(frame.P<2||frame.P>16)throw new Error('JPEG Lossless: unsupported precision '+frame.P);
    }else if(m===0xDD){ri=(u8[p+2]<<8)|u8[p+3];}
    else if(SOF_BAD(m))throw new Error('JPEG is not lossless (SOF'+(m-0xC0)+')');
    else if(m===0xDA){
      if(!frame)throw new Error('JPEG: scan before frame header');
      const ns=u8[p+2];if(ns!==1)throw new Error('JPEG Lossless: only single-component scans supported');
      const t=tables[u8[p+4]>>4];if(!t)throw new Error('JPEG: missing Huffman table');
      return scan(u8,end,frame,t,u8[p+3+2*ns],u8[p+5+2*ns]&15,ri);
    }
    p=end;
  }
  throw new Error('JPEG: no scan found');
}
function scan(u8,start,fr,T,ss,pt,ri){
  if(ss<1||ss>7)throw new Error('JPEG Lossless: bad predictor '+ss);
  const n=u8.length,W=fr.W,H=fr.H,total=W*H,out=new Uint16Array(total),init=1<<(fr.P-pt-1);
  const{fast,mincode,maxcode,valptr,syms}=T;
  let pos=start,acc=0,nb=0,marker=false;
  const fill=()=>{
    while(nb<=24){
      let b=0;
      if(!marker){
        if(pos>=n)marker=true;
        else{b=u8[pos];if(b===0xFF){if(u8[pos+1]===0)pos+=2;else{marker=true;b=0;}}else pos++;}
      }
      acc=((acc<<8)|b)>>>0;nb+=8;
    }
  };
  let r0=0,x=0;
  for(let i=0;i<total;i++){
    if(ri&&i>0&&i%ri===0){
      while(pos<n-1&&!(u8[pos]===0xFF&&u8[pos+1]>=0xD0&&u8[pos+1]<=0xD7))pos++;
      pos+=2;acc=0;nb=0;marker=false;r0=i;
    }
    fill();
    let s,e=fast[(acc>>>(nb-10))&1023];
    if(e){nb-=e>>8;s=e&255;}
    else{
      s=-1;
      for(let l=11;l<=16;l++){
        const c=(acc>>>(nb-l))&((1<<l)-1);
        if(maxcode[l]>=0&&c<=maxcode[l]&&c>=mincode[l]){s=syms[valptr[l]+c-mincode[l]];nb-=l;break;}
      }
      if(s<0)throw new Error('JPEG: invalid Huffman code at sample '+i);
    }
    let diff=0;
    if(s===16)diff=32768;
    else if(s>0){
      if(nb<s)fill();
      const v=(acc>>>(nb-s))&((1<<s)-1);nb-=s;
      diff=v<(1<<(s-1))?v-(1<<s)+1:v;
    }
    let pred;
    if(i===r0)pred=init;
    else if(i<r0+W)pred=out[i-1];
    else if(x===0)pred=out[i-W];
    else{
      const a=out[i-1],b=out[i-W],c=out[i-W-1];
      switch(ss){case 1:pred=a;break;case 2:pred=b;break;case 3:pred=c;break;case 4:pred=a+b-c;break;case 5:pred=a+((b-c)>>1);break;case 6:pred=b+((a-c)>>1);break;default:pred=(a+b)>>1;}
    }
    out[i]=(pred+diff)&0xFFFF;
    if(++x===W)x=0;
  }
  if(pt)for(let i=0;i<total;i++)out[i]<<=pt;
  return{width:W,height:H,precision:fr.P,data:out};
}
