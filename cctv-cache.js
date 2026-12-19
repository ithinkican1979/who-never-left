/* Camera frames and visibility masks generated from the same R9 geometry.
   Preloading them keeps static ray tracing off the playback thread. */
const cctvCache={ready:false,C1:{},C1Depth:{},C2:{},meta:null};
async function cctvLoadCache(){
 const base='assets/cctv-cache/';
 const embedded=typeof CCTV_EMBEDDED_ASSETS!=='undefined'?CCTV_EMBEDDED_ASSETS:{};
 const source=name=>embedded[base+name]||base+name;
 async function pixels(filename){
  const img=new Image();img.src=source(filename);
  await img.decode();
  if(img.naturalWidth!==480||img.naturalHeight!==300)throw Error('Camera frame size mismatch: '+filename);
  const canvas=document.createElement('canvas');canvas.width=480;canvas.height=300;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.drawImage(img,0,0);
  return context.getImageData(0,0,480,300);
 }
 async function floats(filename,length){
  let buffer;
  if(embedded[base+filename]){
   const raw=atob(embedded[base+filename].split(',')[1]),bytes=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
   buffer=bytes.buffer;
  }else{
   const response=await fetch(source(filename));
   if(!response.ok)throw Error('Camera mask unavailable: '+filename);
   buffer=await response.arrayBuffer();
  }
  const data=new Float32Array(buffer);
  if(data.length!==length)throw Error('Camera mask size mismatch: '+filename);
  return data;
 }
 const fovs=['90','56','120'],mixes=[['0','0'],['.3','30'],['1','100']];
 await Promise.all([
  ...fovs.map(async f=>{const [frame,depth]=await Promise.all([
    pixels('C1-'+f+'.png'),floats('C1-'+f+'.depth',480*300)]);
   cctvCache.C1[f]=frame;cctvCache.C1Depth[f]=depth;}),
  ...mixes.map(async ([mix,n])=>{cctvCache.C2[mix]=await pixels('C2-'+n+'.png')}),
  floats('C2-visibility.bin',480*300*4).then(data=>cctvCache.meta=data)
 ]);
 cctvCache.ready=true;
}
