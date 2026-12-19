/* Photo-based CCTV actors. The replay's camera positions, event tracks, geometry,
   observation windows, evidence messages and case logic remain in replay.html. */
const CCTV_ACTOR_FILES={
 '许知夏':'xu-zhixia.webp','林晚宁':'lin-wanning.webp',
 '陈序':'chen-xu.webp','周予安':'zhou-yuan.webp',
 '周予安:动作':'zhou-yuan-swing.webp'
};
const CCTV_ACTOR_IMAGES={}, CCTV_WALK_IMAGES={};
const CCTV_WALK_META={
 '许知夏':{file:'xu-zhixia.webp',count:18,phase:.13},
 '林晚宁':{file:'lin-wanning.webp',count:18,phase:.36},
 '陈序':{file:'chen-xu.webp',count:18,phase:.57},
 '周予安':{file:'zhou-yuan.webp',count:24,phase:.78}
};
let cctvSpriteRevision=0;
function cctvLoadActor(name,file,target){
 return new Promise(resolve=>{
  const img=new Image();
  img.onload=()=>{target[name]=img;cctvSpriteRevision++;resolve(true)};
  img.onerror=()=>{console.warn('监控人物素材加载失败：'+file);resolve(false)};
  const path='assets/monitor-people/'+file;
  img.src=typeof CCTV_EMBEDDED_ASSETS!=='undefined'?(CCTV_EMBEDDED_ASSETS[path]||path):path;
 });
}
const cctvActorsLoaded=Promise.all([
 ...Object.entries(CCTV_ACTOR_FILES).map(([name,file])=>cctvLoadActor(name,file,CCTV_ACTOR_IMAGES)),
 ...Object.entries(CCTV_WALK_META).map(([name,meta])=>cctvLoadActor(name,'walk/'+meta.file,CCTV_WALK_IMAGES))
]);

let cctvActorLayer=null;
function cctvPaintPeople(frame,people,camera,visibleAt,reflection=false,mix=0){
 const {o,f,r,u,k,W,H}=camera;
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const project=p=>{const d=[p[0]-o[0],p[1]-o[1],p[2]-o[2]],z=dot(d,f);
  return z>.05?[W/2+dot(d,r)/z*W/(2*k),H/2-dot(d,u)/z*W/(2*k),z]:null};
 const layer=cctvActorLayer||(cctvActorLayer=document.createElement('canvas'));
 if(layer.width!==W)layer.width=W;if(layer.height!==H)layer.height=H;
 const cx=layer.getContext('2d',{willReadFrequently:true});
 // Far figures first so the nearer figure can cover them when paths overlap.
 const sorted=people.map(p=>({...p,depth:project([p.x,reflection?15.3-p.y:p.y,.8])?.[2]||0}))
  .filter(p=>p.depth>0).sort((a,b)=>b.depth-a.depth);
 // Ground contact shadow is projected onto the floor, not painted on walls.
 // Draw all shadows before people so they cannot darken another actor.
 if(!reflection)for(const p of sorted){
  if(p.fall)continue;
  const center=project([p.x,p.y,.01]);if(!center)continue;
  const pts=[[-.36,-.36],[-.36,.36],[.36,-.36],[.36,.36]].map(([dx,dy])=>project([p.x+dx,p.y+dy,.01])).filter(Boolean);
  if(!pts.length)continue;
  const x0=Math.max(0,Math.floor(Math.min(...pts.map(q=>q[0])))),x1=Math.min(W,Math.ceil(Math.max(...pts.map(q=>q[0]))));
  const y0=Math.max(0,Math.floor(Math.min(...pts.map(q=>q[1])))),y1=Math.min(H,Math.ceil(Math.max(...pts.map(q=>q[1]))));
  for(let py=y0;py<y1;py++)for(let px=x0;px<x1;px++){
   const rx=(2*(px+.5)/W-1)*k,ry=(H-2*(py+.5))/W*k;
   const ray=f.map((v,j)=>v+r[j]*rx+u[j]*ry);
   if(ray[2]>=-.001)continue;
   const z=(.01-o[2])/ray[2],dx=o[0]+ray[0]*z-p.x,dy=o[1]+ray[1]*z-p.y;
   const forward=dx*Math.cos(p.heading)+dy*Math.sin(p.heading),side=-dx*Math.sin(p.heading)+dy*Math.cos(p.heading);
   const q=(forward/.33)**2+(side/.22)**2;if(q>=1)continue;
   const i=py*W+px,d=z*Math.sqrt(1+rx*rx+ry*ry);
   if(!visibleAt(i,d))continue;
   const strength=.18*(1-q)**1.6,n=i*4;
   for(let c=0;c<3;c++)frame.data[n+c]=Math.round(frame.data[n+c]*(1-strength));
  }
 }
 for(const p of sorted){
  const swing=p.name==='周予安'?Math.max(0,Math.min(1,((p.gesture||0)-.18)/.52)):0;
  const variants=swing>0?[[p.name,1-swing],['周予安:动作',swing]]:[[p.name,1]];
  for(const [pose,poseOpacity] of variants){
  if(poseOpacity<=0)continue;
  const img=CCTV_ACTOR_IMAGES[pose]||CCTV_ACTOR_IMAGES[p.name];if(!img)continue;
  const tilt=Math.max(0,Math.min(1,p.fall||0))*Math.PI/2;
  const dir=[Math.cos(p.heading),Math.sin(p.heading)];
  const y=reflection?15.3-p.y:p.y,fy=reflection?-dir[1]:dir[1];
  const hip=Math.max(.19,.84*Math.cos(tilt)+.12*Math.sin(tilt));
  const top=project([p.x+dir[0]*Math.sin(tilt)*.79,y+fy*Math.sin(tilt)*.79,hip+.79*Math.cos(tilt)]);
  const feet=project([p.x-dir[0]*Math.sin(tilt)*.80,y-fy*Math.sin(tilt)*.80,hip-.80*Math.cos(tilt)]);
  if(!top||!feet)continue;
  const h=Math.hypot(top[0]-feet[0],top[1]-feet[1]);if(h<3||h>Math.max(W,H)*3)continue;
  const walkMeta=p.walk&&!p.fall&&!swing?CCTV_WALK_META[p.name]:null;
  const atlas=walkMeta?CCTV_WALK_IMAGES[p.name]:null;
  const w=atlas?h*240/416:h*(img.width/img.height),angle=Math.atan2(top[0]-feet[0],feet[1]-top[1]);
  cx.clearRect(0,0,W,H);cx.save();cx.translate(feet[0],feet[1]);cx.rotate(angle);
  // Real pose changes, sampled by simulation time. Both cameras use the same
  // gait phase; the mirrored direction is chosen from projected travel.
  if(atlas){
   const cycle=((p.time*.94+walkMeta.phase)%1+1)%1;
   const index=Math.floor(cycle*walkMeta.count)%walkMeta.count;
   const forward=project([p.x+dir[0]*.3,y+fy*.3,.84]);
   const center=project([p.x,y,.84]);
   const flip=forward&&center&&forward[0]<center[0];
   if(flip)cx.scale(-1,1);
   const bob=-Math.sin(cycle*4*Math.PI)*.006*h;
   cx.drawImage(atlas,(index%6)*240,Math.floor(index/6)*432,240,432,-w/2,-h*424/416+bob,w,h*432/416);
  }else{
   const sway=p.fall?0:Math.sin(p.time*2.1+p.name.length)*.002;
   cx.rotate(sway);cx.drawImage(img,-w/2,-h,w,h);
  }
  cx.restore();
  const x0=Math.max(0,Math.floor(Math.min(top[0],feet[0])-w-3));
  const x1=Math.min(W,Math.ceil(Math.max(top[0],feet[0])+w+3));
  const y0=Math.max(0,Math.floor(Math.min(top[1],feet[1])-w-3));
  const y1=Math.min(H,Math.ceil(Math.max(top[1],feet[1])+w+3));
  if(x1<=x0||y1<=y0)continue;
  const pixels=cx.getImageData(x0,y0,x1-x0,y1-y0).data;
  for(let py=y0;py<y1;py++)for(let px=x0;px<x1;px++){
   const i=py*W+px,j=((py-y0)*(x1-x0)+(px-x0))*4,alpha=pixels[j+3]/255;
   if(alpha<.04)continue;
   // Camera projection stores axial depth, whereas cached visibility stores distance along the unit ray.
   const rx=(2*(px+.5)/W-1)*k,ry=(H-2*(py+.5))/W*k;
   const vx=top[0]-feet[0],vy=top[1]-feet[1];
   const q=Math.max(0,Math.min(1,((px+.5-feet[0])*vx+(py+.5-feet[1])*vy)/(h*h)));
   const z=1/((1-q)/feet[2]+q/top[2]);
   const distance=z*Math.sqrt(1+rx*rx+ry*ry);
   if(!visibleAt(i,distance))continue;
   const strength=alpha*poseOpacity*(reflection?Math.min(1,mix):1);
   if(strength<=0)continue;
   const col=cctvSensor([
    Math.min(255,pixels[j]*1.13+11),Math.min(255,pixels[j+1]*1.13+11),
    Math.min(255,pixels[j+2]*1.13+11)],i,W,H);
   const n=i*4;for(let c=0;c<3;c++)frame.data[n+c]=Math.round(frame.data[n+c]*(1-strength)+col[c]*strength);
  }
  }
 }
}
