const LONG=new Set(['OB','OW','OF','OD','OL','OV','SQ','UN','UT','UC','UR','SV','UV']);
const W={'00080008':['imageType','T'],'00080060':['modality','S'],'0008103E':['seriesDesc','S'],'00180010':['contrastAgent','S'],
'00180015':['bodyPart','S'],'00180050':['sliceThickness','N'],'00181210':['kernel','S'],'0020000D':['studyUID','S'],'0020000E':['seriesUID','S'],
'00200011':['seriesNumber','N'],'00200013':['instanceNumber','N'],'00200032':['ipp','A'],'00200037':['iop','A'],'00200052':['forUID','S'],
'00280002':['samples','U'],'00280004':['photometric','S'],'00280008':['frames','N'],'00280010':['rows','U'],'00280011':['cols','U'],
'00280030':['pixelSpacing','A'],'00280100':['bitsAllocated','U'],'00280103':['pixelRep','U'],'00281050':['wc','A'],'00281051':['ww','A'],
'00281052':['intercept','N'],'00281053':['slope','N']};
const hex=(g,e)=>((g<<16|e)>>>0).toString(16).toUpperCase().padStart(8,'0');
function dec(t,buf,p,len){
  if(t==='U')return len>=2?new DataView(buf,p,len).getUint16(0,true):null;
  const u=new Uint8Array(buf,p,len);let s='';
  for(let i=0;i<len;i++)s+=String.fromCharCode(u[i]);
  s=s.replace(/[\0 ]+$/,'').replace(/^ +/,'');
  if(t==='S')return s;
  const parts=s.split('\\');
  if(t==='T')return parts.map(x=>x.trim());
  const nums=parts.map(Number).filter(Number.isFinite);
  return t==='N'?(nums.length?nums[0]:null):nums;
}
function hdr(dv,pos,implicit,n){
  if(pos+8>n)return null;
  const g=dv.getUint16(pos,true),e=dv.getUint16(pos+2,true);
  if(g===0xFFFE||implicit)return{g,e,len:dv.getUint32(pos+4,true),vp:pos+8};
  const vr=String.fromCharCode(dv.getUint8(pos+4),dv.getUint8(pos+5));
  if(LONG.has(vr)){if(pos+12>n)return null;return{g,e,len:dv.getUint32(pos+8,true),vp:pos+12};}
  return{g,e,len:dv.getUint16(pos+6,true),vp:pos+8};
}
function skipSeq(dv,pos,imp,n){
  for(;;){
    const h=hdr(dv,pos,true,n);if(!h||h.g!==0xFFFE)return -1;
    if(h.e===0xE0DD)return h.vp;
    if(h.e!==0xE000)return -1;
    if(h.len===0xFFFFFFFF){pos=skipItem(dv,h.vp,imp,n);if(pos<0)return -1;}else pos=h.vp+h.len;
    if(pos>n)return -1;
  }
}
function skipItem(dv,pos,imp,n){
  for(;;){
    const h=hdr(dv,pos,imp,n);if(!h)return -1;
    if(h.g===0xFFFE&&h.e===0xE00D)return h.vp;
    if(h.len===0xFFFFFFFF){pos=skipSeq(dv,h.vp,imp,n);if(pos<0)return -1;}else pos=h.vp+h.len;
    if(pos>n)return -1;
  }
}
export function parseDicom(buf){
  const n=buf.byteLength,dv=new DataView(buf);
  if(n<132||dv.getUint32(128,false)!==0x4449434d)return{error:'not DICOM (no DICM header)'};
  let pos=132,ts='1.2.840.10008.1.2.1';
  for(;;){
    const h=hdr(dv,pos,false,n);if(!h)return{error:'truncated'};
    if(h.g!==2)break;
    if(h.vp+h.len>n)return{error:'truncated'};
    if(h.e===0x10)ts=dec('S',buf,h.vp,h.len);
    pos=h.vp+h.len;
  }
  if(ts==='1.2.840.10008.1.2.2')return{error:'unsupported transfer syntax (big-endian)'};
  const imp=ts==='1.2.840.10008.1.2';
  const o={transferSyntax:ts,compressed:!['1.2.840.10008.1.2','1.2.840.10008.1.2.1'].includes(ts)};
  for(;;){
    const h=hdr(dv,pos,imp,n);
    if(!h)return pos>=n?{h:o}:{error:'truncated'};
    if(h.g===0x7FE0&&h.e===0x10){o.pixelOffset=h.vp;o.pixelLength=h.len;break;}
    if(h.len===0xFFFFFFFF){pos=skipSeq(dv,h.vp,imp,n);if(pos<0)return{error:'truncated'};continue;}
    if(h.vp+h.len>n)return{error:'truncated'};
    const w=W[hex(h.g,h.e)];
    if(w)o[w[0]]=dec(w[1],buf,h.vp,h.len);
    pos=h.vp+h.len;
  }
  return{h:o};
}
