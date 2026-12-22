import{parseDicom}from'./dicom.js';
import{openZip}from'./zip.js';
import{groupSeries}from'./series.js';
const HEAD=262144;
const junk=n=>/(^|\/)(__MACOSX\/|\.[^\/]*$|Thumbs\.db$)/i.test(n);
export const fromFiles=fl=>Array.from(fl).map(f=>({name:f.webkitRelativePath||f.name,size:f.size,retry:true,
  head:()=>f.slice(0,HEAD).arrayBuffer(),full:()=>f.arrayBuffer()}));
export const fromZip=f=>openZip(f);
async function inspect(en){
  if(junk(en.name))return{skip:'hidden/system file'};
  if(en.size<132)return{skip:'too small to be DICOM'};
  let buf=await en.head(),r=parseDicom(buf);
  if(en.retry&&buf.byteLength<en.size&&(r.error==='truncated'||(r.h&&r.h.pixelOffset==null))){buf=await en.full();r=parseDicom(buf);}
  if(r.error)return{skip:r.error};
  if(r.h.pixelOffset==null)return{skip:'DICOM without pixel data (e.g. DICOMDIR, report)'};
  if(!r.h.seriesUID)return{skip:'missing SeriesInstanceUID'};
  return{h:r.h};
}
export async function scanEntries(entries,{onProgress=()=>{},cancelled=()=>false}={}){
  const items=[],skipped=[];let i=0,done=0;
  const work=async()=>{
    while(i<entries.length&&!cancelled()){
      const en=entries[i++];
      try{const r=await inspect(en);if(r.h)items.push({entry:en,h:r.h});else skipped.push({name:en.name,reason:r.skip});}
      catch(e){skipped.push({name:en.name,reason:String(e.message||e)});}
      if(++done%25===0||done===entries.length)onProgress(done,entries.length);
    }
  };
  await Promise.all(Array.from({length:entries.length&&entries[0].retry?16:3},work));
  return{series:groupSeries(items),skipped,total:entries.length,dicom:items.length,cancelled:cancelled()};
}
