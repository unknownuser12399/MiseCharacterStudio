// Adapter for optional, local, single-person predictions in crop pixels.
// Never interpret a photographic model's body shape as the character mesh.
function StandingPose(){
 const sides=['left','right']
 const core=['nose',...['Eye','Ear','Shoulder','Elbow','Wrist','Hip','Knee','Ankle'].flatMap(k=>sides.map(s=>s+k))]
 const feet=sides.flatMap(s=>['BigToe','SmallToe','Heel'].map(k=>s+k))
 const hands=sides.flatMap(s=>['Thumb','Index','Middle','Ring','Little'].flatMap(k=>[0,1,2,3].map(i=>s+k+i)))
 const names=[...core,...feet,...hands]
 const range=(n,start=0)=>Array.from({length:n},(_,i)=>i+start)
 // MHR stores right fingertips first, then the wrist, then the left hand.
 const fingers=start=>range(5).flatMap(i=>range(4,start+4*i).reverse())
 const mhr=[...range(9),62,41,...range(12,9),...fingers(42),...fingers(21)]
 const order={coco17:range(17),coco133:[...range(23),...range(20,92),...range(20,113)],mhr63:mhr,mhr70:mhr}
 const median=values=>{
  const a=values.slice().sort((x,y)=>x-y)
  return (a[(a.length-1)>>1]+a[a.length>>1])/2
 }
 function read(pred,w,h){
  if(!pred||!Object.hasOwn(order,pred.layout)||!Array.isArray(pred.points)||
      pred.points.length!==Number(pred.layout.replace(/\D/g,'')))throw Error('Expected a COCO 17/133 or MHR 63/70 pose.')
  if(pred.width!==w||pred.height!==h)throw Error('Pose and image sizes differ. Export landmarks in the cropped image coordinates.')
  const points={}
  const point=(name,index)=>{
   const p=pred.points[index]
   if(p===null)return
   if(!Array.isArray(p)||(p.length!==2&&p.length!==3)||!p.every(Number.isFinite))throw Error('Use null or [x, y, confidence] for each joint.')
   const [x,y,c=.75]=p
   if(x<0||y<0||x>=w||y>=h||c<=.10)return
   points[name]=[x,y,Math.min(1,c)]
  }
  order[pred.layout].forEach((j,i)=>point(names[i],j))
  if(pred.layout==='coco133')for(let i=0;i<68;i++)point('face'+i,i+23)
  return points
 }
 function combine(image,predictions=[]){
  const {width:w,height:h}=image
  const inputs=Array.isArray(predictions)?predictions:[predictions]
  if(!inputs.length&&!Object.keys(image.hints||{}).length)throw Error('No pose inputs.')
  if(inputs.length>16)throw Error('Use at most 16 predictions per view.')
  const sources=inputs.map(p=>read(p,w,h))
  if(Object.keys(image.hints||{}).length)sources.push(image.hints)
  const hints={},detail={},conflicts=[],uncertain=[]
  const layouts=inputs.map(p=>p.layout)
  if(sources.length>inputs.length)layouts.push('coco17')
  const scale=median(sources.map(row=>{
   const ys=core.map(k=>row[k]?.[1]).filter(Number.isFinite)
   return ys.length>=9?Math.max(.34*h,Math.max(...ys)-Math.min(...ys)):h
  }))
  const threshold=.038*scale
  for(const name of names.concat(range(68).map(i=>'face'+i))){
   const obs=sources.map(s=>s[name]).filter(Boolean)
   const body=core.includes(name)
   if(!obs.length){
    if(body)uncertain.push(name)
    continue
   }
   const x=median(obs.map(p=>p[0])),y=median(obs.map(p=>p[1]))
   const distance=obs.map(p=>Math.hypot(p[0]-x,p[1]-y))
   const r=median(distance)/threshold
   // Model scores are not interchangeable likelihoods. Bound the impact
   // of a single confident outlier, even with missing or weak peers.
   const weights=obs.map((p,i)=>(.4+.6*p[2])/(1+(distance[i]/threshold)**2))
   const sum=weights.reduce((a,b)=>a+b)
   const q=[0,1].map(i=>obs.reduce((s,p,j)=>s+p[i]*weights[j],0)/sum)
   const support=body?Math.min(1,.38+1.1*obs.length/sources.length):1
   q.push(median(obs.map(p=>p[2]))*support/(1+.7*r*r))
   if(body&&(q[2]<.25||sources.length>=3&&obs.length<2))uncertain.push(name)
   if(body&&Math.max(...distance)>threshold)conflicts.push(name)
   if(body)hints[name]=q
   else detail[name]=q
  }
  const face=range(68).map(i=>detail['face'+i]??null)
  const subset=keys=>Object.fromEntries(keys.filter(k=>detail[k]).map(k=>[k,detail[k]]))
  const guide={width:w,height:h,layouts,conflicts,uncertain,hints,feet:subset(feet),hands:subset(hands)}
  if(face.some(Boolean))guide.face68=face
  return {hints,guide}
 }
 return {core,read,combine}
}
if(typeof module!=='undefined')module.exports=StandingPose
