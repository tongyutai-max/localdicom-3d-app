import{decodeLossless}from'./lossless.js';
export const DECODABLE=new Set(['1.2.840.10008.1.2.4.57','1.2.840.10008.1.2.4.70']);
function fragments(buf,pos){
  const dv=new DataView(buf),n=buf.byteLength,parts=[];let total=0,first=true;
  while(pos+8<=n){
    const g=dv.getUint16(pos,true),e=dv.getUint16(pos+2,true),len=dv.getUint32(pos+4,true);pos+=8;
    if(g!==0xFFFE)throw new Error('bad encapsulated pixel data');
    if(e===0xE0DD)break;
    if(e!==0xE000||len===0xFFFFFFFF||pos+len>n)throw new Error('bad or truncated pixel data fragment');
    if(!first){parts.push(new Uint8Array(buf,pos,len));total+=len;}
    first=false;pos+=len;
  }
  if(!total)throw new Error('no compressed pixel data');
  const out=new Uint8Array(total);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}
  return out;
}
export function getPixels(buf,h){
  const cnt=h.rows*h.cols,B=h.bitsAllocated/8;
  if(!h.compressed){
    if(buf.byteLength<h.pixelOffset+cnt*B)throw new Error('truncated pixel data');
    const raw=buf.slice(h.pixelOffset,h.pixelOffset+cnt*B);
    return B===1?new Uint8Array(raw):(h.pixelRep?new Int16Array(raw):new Uint16Array(raw));
  }
  if(!DECODABLE.has(h.transferSyntax))throw new Error('unsupported compression '+h.transferSyntax);
  const d=decodeLossless(fragments(buf,h.pixelOffset));
  if(d.width!==h.cols||d.height!==h.rows)throw new Error('decoded size does not match header');
  if(B===1)return Uint8Array.from(d.data);
  return h.pixelRep?new Int16Array(d.data.buffer):d.data;
}
