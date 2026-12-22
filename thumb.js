export async function drawThumb(series,canvas){
  const ctx=canvas.getContext('2d'),S=canvas.width;
  const none=t=>{ctx.fillStyle='#101a2e';ctx.fillRect(0,0,S,S);ctx.fillStyle='#8fa3bf';ctx.font='11px sans-serif';ctx.fillText(t,6,S/2);};
  const sl=series.slices[series.slices.length>>1],h=sl.h;
  if(h.compressed||h.samples!==1||(h.frames||1)>1||![8,16].includes(h.bitsAllocated))return none('no preview');
  try{
    const buf=await sl.entry.full(),bytes=h.bitsAllocated/8,cnt=h.rows*h.cols;
    const raw=buf.slice(h.pixelOffset,h.pixelOffset+cnt*bytes);
    const a=bytes===1?new Uint8Array(raw):(h.pixelRep?new Int16Array(raw):new Uint16Array(raw));
    const sc=h.slope||1,ic=h.intercept||0;
    let wc=h.wc&&h.wc[0],ww=h.ww&&h.ww[0];
    if(!(ww>0)){if(series.modality==='CT'){wc=40;ww=400;}else{let mn=1e9,mx=-1e9;for(let i=0;i<cnt;i+=7){mn=Math.min(mn,a[i]);mx=Math.max(mx,a[i]);}wc=(mn+mx)/2;ww=Math.max(1,mx-mn);}}
    const img=ctx.createImageData(S,S),inv=h.photometric==='MONOCHROME1';
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){
      const v=a[Math.floor(y*h.rows/S)*h.cols+Math.floor(x*h.cols/S)]*sc+ic;
      let g=Math.round(255*((v-(wc-ww/2))/ww));g=g<0?0:g>255?255:g;if(inv)g=255-g;
      const k=(y*S+x)*4;img.data[k]=img.data[k+1]=img.data[k+2]=g;img.data[k+3]=255;
    }
    ctx.putImageData(img,0,0);
  }catch(e){none('preview failed');}
}
