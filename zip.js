const dv32=(d,o)=>d.getUint32(o,true),dv16=(d,o)=>d.getUint16(o,true);
export async function openZip(file){
  const size=file.size,tl=Math.min(size,65557);
  const tail=new DataView(await file.slice(size-tl,size).arrayBuffer());
  let p=-1;
  for(let i=tl-22;i>=0;i--){if(dv32(tail,i)===0x06054b50){p=i;break;}}
  if(p<0)throw new Error('Not a ZIP file');
  const cdSize=dv32(tail,p+12),cdOff=dv32(tail,p+16);
  if(dv16(tail,p+10)===0xFFFF||cdSize===0xFFFFFFFF||cdOff===0xFFFFFFFF)throw new Error('ZIP64 not supported yet');
  const cd=new DataView(await file.slice(cdOff,cdOff+cdSize).arrayBuffer());
  const td=new TextDecoder(),entries=[];
  for(let o=0;o+46<=cd.byteLength&&dv32(cd,o)===0x02014b50;){
    const flags=dv16(cd,o+8),method=dv16(cd,o+10),csize=dv32(cd,o+20),usize=dv32(cd,o+24);
    const nl=dv16(cd,o+28),el=dv16(cd,o+30),cl=dv16(cd,o+32),off=dv32(cd,o+42);
    const name=td.decode(new Uint8Array(cd.buffer,cd.byteOffset+o+46,nl));
    o+=46+nl+el+cl;
    if(name.endsWith('/'))continue;
    const full=async()=>{
      if(flags&1)throw new Error('encrypted ZIP entry');
      const lh=new DataView(await file.slice(off,off+30).arrayBuffer());
      if(dv32(lh,0)!==0x04034b50)throw new Error('bad ZIP local header');
      const s=off+30+dv16(lh,26)+dv16(lh,28),blob=file.slice(s,s+csize);
      if(method===0)return blob.arrayBuffer();
      if(method!==8)throw new Error('unsupported ZIP compression '+method);
      if(typeof DecompressionStream==='undefined')throw new Error('DecompressionStream not available');
      return new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    };
    entries.push({name,size:usize,retry:false,head:full,full});
  }
  return entries;
}
