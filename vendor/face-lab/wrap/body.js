// Body proportions in the base cage's metre space. Attach before subdivision.
function BodyFit(solver,base,T){
 const curves=(typeof BodyCurves==='function'?BodyCurves:require('./curves.js'))()
 const {correspondence}=(typeof StandingRig==='function'?StandingRig:require('./rig.js'))()
 const relaxVolume=(typeof SoftVolume==='function'?SoftVolume:require('./volume.js'))()
 const groups=[
  ['Proportions',['heightCm','Height',30,400,0],['headSize','Head size',.6,3.8],['frame','Body frame',0.55,1.65],['neck','Neck length',0.4,2.2],['neckWidth','Neck thickness',0.52,1.85],['torso','Torso length',0.5,1.8]],
  ['Torso',['shoulder','Shoulder width',0.63,1.65],['rib','Rib cage',0.55,1.65],['breast','Breast volume',0,7],['waist','Waist',0.5,1.85],['pelvis','Pelvis width',0.6,2.5],['glutes','Glute size',0,5]],
  ['Arms & hands',['arm','Arm length',0.4,2.2],['upperArm','Upper arm length',.45,1.9],['forearm','Forearm length',.45,1.9],['armWidth','Arm thickness',0.5,1.9],
   ['upperArmWidth','Upper arm',0.45,2.2],['forearmWidth','Forearm',0.45,2.2],
   ['wristWidth','Wrist thickness',0.5,1.9],['hand','Hand size',0.45,2]],
  ['Legs & feet',['leg','Leg length',0.4,2.2],['thigh','Thigh length',.45,1.9],['shin','Lower leg length',.45,1.9],['legWidth','Leg thickness',0.5,1.9],
   ['thighWidth','Thigh thickness',0.5,2],['kneeWidth','Knee thickness',0.55,1.85],['kneeSpacing','Knee spacing',.44,1.58],
   ['shinWidth','Lower leg',0.45,2.2],['ankleWidth','Ankle thickness',0.5,1.9],['foot','Foot size',0.45,2]]
 ]
 const fields=groups.flatMap(g=>g.slice(1)),defaults=Object.fromEntries(fields.map(([k,,,,d=1])=>[k,d]))
 // Relative estimates from the four turnarounds, excluding shoes and accessories.
 const examples=[
  {frame:.80,neck:.85,torso:1.04,shoulder:.95,rib:1.01,breast:.18,waist:1.14,pelvis:.88,arm:1.10,armWidth:1.04,leg:1.07,legWidth:1.01,hand:.84,foot:.93},
  {frame:.93,neck:1.12,torso:1.04,shoulder:1.02,rib:1.04,breast:2.28,waist:1.18,pelvis:.91,arm:1.12,armWidth:.98,leg:1.02,legWidth:.97,hand:.81,foot:.93},
  {frame:.84,neck:.83,torso:1.03,shoulder:.99,rib:1.01,breast:1.67,waist:1.19,pelvis:.90,arm:1.12,armWidth:1.02,leg:1.10,legWidth:.98,hand:.90,foot:.97},
  {frame:.96,neck:1.07,torso:1.04,shoulder:1.01,rib:1.02,breast:1.89,waist:1.15,pelvis:1.03,arm:1.07,armWidth:.98,leg:1.03,legWidth:1.06,hand:.85,foot:.96}
 ]
 // Starting proportions, independent of metric height. Each remains editable.
 const styles={
  SD:{headSize:3,frame:.76,neck:.86,torso:.61,shoulder:1.05,waist:1.23,breast:0,glutes:.46,arm:.54,leg:.46,armWidth:1.19,legWidth:1.08,hand:1.1,foot:1.08},
  Compact:{headSize:1.92,frame:.86,neck:.92,torso:.77,arm:.74,leg:.7,waist:1.16,breast:.18,glutes:.7,hand:1.06,foot:1.13},
  Regular:{},
  Tall:{headSize:.94,torso:1.04,arm:1.11,leg:1.21,shin:1.05,waist:.93},
  Broad:{headSize:1.02,shoulder:1.3,rib:1.28,waist:1.32,pelvis:1.14,armWidth:1.37,legWidth:1.2,neckWidth:1.19,hand:1.14,breast:.24},
  Exaggerated:{headSize:.9,shoulder:1.14,rib:.85,breast:2.5,waist:.73,pelvis:1.28,glutes:1.65,leg:1.28,thighWidth:1.2,shin:1.11,arm:1.08}
 }
 const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(v,h))
 const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
 // Integral of a smooth step, used for axial stretch with soft endpoints.
 function ramp(x,r){
  if(x<=-r)return 0
  if(x>=r)return x
  const u=.5+.5*x/r
  return r*u*u*u*(2-u)
 }
 const span=(x,a,b,r)=>ramp(x-a,r)-ramp(x-b,r)
 function normalize(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid body settings')
  for(const k in input)if(k!=='contour'&&(!Object.hasOwn(defaults,k)||!Number.isFinite(input[k])))throw Error('Invalid body parameter')
  const p={...defaults}
  if('contour' in input)p.contour=curves.validate(input.contour)
  // Slider endpoints are suggestions. Keep valid typed and imported values.
  for(const [k,,min] of fields){
   const v=input[k]
   if(v==null)continue
   if(v<0 || (v===0 && min>0 && k!=='heightCm') || !Number.isFinite(Math.fround(v)) || (v>0 && Math.fround(v*.00001)===0))
    throw Error('Invalid body dimension: '+k)
   p[k]=v
  }
  return p
 }
 const N=base.bodyIndex[12],F=base.faces.slice(0,-T.faces.length),V=base.vertices.slice(0,N)
 const adj=V.map(()=>new Set()),key=(a,b)=>Math.min(a,b)*N+Math.max(a,b)
 const pair=new Map()
 F.forEach((f,i)=>f.forEach((a,j)=>{
  const b=f[(j+1)%4],id=key(a,b)
  adj[a].add(b);adj[b].add(a)
  if(!pair.has(id))pair.set(id,[])
  pair.get(id).push([i,j])
 }))
 // Only split entire closed strips running around one limb.
 const strips=[],seen=new Set()
 for(const id of pair.keys()){
  if(seen.has(id))continue
  let k=id,i=-1;const strip=[]
  while(!seen.has(k)){
   seen.add(k)
   const next=pair.get(k).find(([q])=>q!==i)
   if(!next)break
   const j=next[1];i=next[0]
   const f=F[i],a=f[j],b=f[(j+1)%4],c=f[(j+2)%4],d=f[(j+3)%4]
   strip.push([i,a,b,c,d]);k=key(c,d)
  }
  if(k!==id||strip.length<8||strip.length>12)continue
  const mean=fn=>strip.reduce((s,[,a,b])=>s+fn(V[a],V[b]),0)/strip.length
  const x=Math.abs(mean((a,b)=>(a[0]+b[0])/2)),y=mean((a,b)=>(a[1]+b[1])/2)
  const limb=x>.21&&x<.46&&y>1.1?'arm':x>.075&&x<.13&&y>.17&&y<.83?'leg':null
  if(!limb||mean((a,b)=>Math.abs(a[1]-b[1]))<(limb==='arm'?.019:.04))continue
  strips.push({limb,strip})
 }
 // Build three targets on the rest cage. Preset sections put the apex
 // around 70% of the hip-to-neck span, with a longer upper transition.
 // The full one-ring is needed for both vertex and edge stencils of
 // Catmull-Clark. Keep its depth on the ribs but let the inner rails slide sideways.
 const ribStrip=.018
 const sternum=V.map(([x,y,z])=>Math.abs(x)<=ribStrip&&y>1.21&&y<1.477&&z>.019)
 function chestKeys(){
  const mask=V.map(([x,y,z])=>Math.abs(x)<.129&&y>1.248&&y<1.424&&z>.03)
  const relax=(row,orig,hold)=>row.map((p,i)=>{
   if(!mask[i])return p
   const ids=[...adj[i]]
   return p.map((q,k)=>.3*q+.7*(hold*orig[i][k]+(1-hold)*ids.reduce((s,j)=>s+row[j][k],0)/ids.length))
  })
  // Relax crowded fold loops before projecting the shallow key onto the rib arc.
  let flat=V.slice()
  for(let step=0;step<26;step++)flat=relax(flat,V,.007)
  flat=flat.map(([x,y,z],i)=>{
   if(!mask[i])return V[i]
   const t=y-1.31
   const arc=.101-.285*t-1.42*t*t-3.65*x*x
   const w=smooth(.129,.085,Math.abs(x))*smooth(1.43,1.385,y)*smooth(1.245,1.285,y)
   const blend=smooth(.03,.077,V[i][2])
   return [x,y,z+w*(arc-z)].map((q,k)=>V[i][k]+blend*(q-V[i][k]))
  })
  const targets=[flat]
  for(const large of [false,true]){
   const initial=V.map(([x,y,z],i)=>{
    if(!mask[i])return V[i]
    const u=Math.abs(x),side=Math.sign(x)
    const band=smooth(1.245,1.304,y)*smooth(1.436,1.35,y)
    const front=smooth(.038,.123,z),center=smooth(.087,.012,u)
    const pole=band*front
    // Keep the sternum shallow, bring the two inner slopes closer and
    // carry the lower pole down instead of stretching the upper slope.
    const X=x-side*.006*smooth(0,.047,u)*pole
    const Y=y-.007*pole
    const Z=z+band*(.013*center+.002*front)
    if(!large)return [X,Y,Z]
    // Preset side sections rise gradually from the upper chest, peak near
    // 70% of torso height and turn back to the ribs under the lower pole.
    const growth=smooth(.013,.048,u)*smooth(.038,.124,z)*smooth(1.248,1.302,y)*smooth(1.435,1.351,y)
    const under=smooth(1.333,1.271,y)
    return [X,
     Y+growth*((y-1.327)*.58-.002),
     Z+(.077-.025*under)*growth+.022*center*band*smooth(.013,.034,u)]
   })
   let row=initial
   for(let j=0;j<5;j++)row=relax(row,initial,large?.68:.86)
   targets.push(row)
  }
  return V.map((p,i)=>{
   // Use the same depth on all three keys, then blend into each inner slope.
   const w=smooth(ribStrip,.040,Math.abs(p[0]))
   const rest=targets[1][i]
   const anchor=rest.map((q,k)=>k===2?q+.62*(flat[i][k]-q):q)
   const delta=targets.map(row=>row[i].map((q,k)=>anchor[k]-p[k]+w*(q-anchor[k])))
   if(mask[i]){
    // Expand each side about its own pole. Compress only part of the
    // distance to the midline so the two inner walls cannot cross.
    const [x,y,z]=p,u=Math.abs(x)
    const band=smooth(1.246,1.306,y)*smooth(1.428,1.355,y)
    const inside=.72*Math.abs(rest[0])*(1-smooth(.028,.063,u))*smooth(.054,.091,z)
    const outside=.079*smooth(.054,.117,u)*smooth(.033,.096,z)
    // Round the lower contour from the front. The lowest point stays
    // under each pole while the outer arc turns up towards the underarm.
    const lower=smooth(1.337,1.289,y)*smooth(1.246,1.278,y)*smooth(.054,.106,z)
    const turn=smooth(.076,.119,u)
    const bottom=smooth(.026,.059,u)*(1-smooth(.079,.106,u))
    const tuck=turn*lower
    delta[1][0]-=Math.sign(x)*.004*tuck
    delta[1][1]+=lower*(.003*turn-.002*bottom)
    delta[2][0]=delta[1][0]+Math.sign(x)*(band*(outside-inside)-.018*tuck)
    delta[2][1]+=lower*(.009*turn-.013*bottom)
   }
   return delta
  })
 }
 const keys=chestKeys()
 // Each key follows one half of this cage. Matching by the undeformed
 // position keeps the other side independent of vertex numbering.
 const mirror=new Map(V.map((q,i)=>[q.join(','),i]))
 const twins=i=>[i,mirror.get([-V[i][0],V[i][1],V[i][2]].join(','))]
 const bilateral=rows=>rows.flatMap(([i,...args])=>twins(i).map(j=>[j,...args]))
 // Sagittal control positions in the original frame (Y and Z in mm).
 // The centre descends within the volume. The lower arc returns towards
 // the fitted abdominal surface while the upper arc follows the clavicle.
 const fullProfile=[]
 for(const [i,y,z] of bilateral([
  [1302,1351,155],[1303,1369,118],[1308,1241,123],[1309,978,182],
  [1348,1111,299],[1349,995,370],[1350,1018,213],[1353,1215,371],
  [1356,1370,120],[1357,1350,159],[1358,1352,148],[1360,1264,213],
  [1361,1218,371],[1362,1204,320],[1363,1198,220],[1364,1332,83],
  [1365,1000,360],[1366,1001,286],[1391,1154,197],[1392,1135,154],
  [1407,1185,174],[1408,1271,166],[1409,1000,255],[1410,1244,147],
  [1411,919,195],[1412,1250,112],[1413,962,190],[1417,1255,97],
  [1418,1268,181],[1419,1105,231],[1420,1282,242],[1421,1100,329],
  [1422,1298,273],[1423,1132,419],[1424,1304,265],[1425,1132,415],
  [1426,1314,161],[1427,1189,236],
 ]))fullProfile[i]=[y/1000,z/1000]
 // Relative weight, descent and clearance (mm) along the lower turn.
 const lowerArc=bilateral([
  [1309,1,13,10],[1391,.55,18,26],[1392,.53,32,15],[1409,.5,15,50],
  [1410,.18,3,14],[1411,.82,4,52],[1413,.62,26,43]
 ])
 const foldSupport=bilateral([
  [549,2,4],[550,3,4],[551,2,4],[1308,1,4],[1392,0,13],
  [1309,0,6],[1408,2,11],[1410,0,8],[1412,0,9]
 ])
 const facing=[[1353,1349,.13],[1361,1365,.036]].flatMap(([a,b,slope])=>
  twins(a).map((i,k)=>[i,twins(b)[k],slope]))
 const wall=F.flatMap((f,i)=>f.every(j=>{
  const [x,y,z]=V[j]
  return x>=0&&x<.21&&y<1.234&&y>.79&&z>=-.006
 })?[i]:[])
 // Evaluate the front envelope over both diagonal choices of the abdominal quads.
 function wallDepth(points,faces,level){
  const tris=[]
  for(const i of wall)for(let j=0;j<(level?4:1);j++){
   const [a,b,c,d]=faces[level?4*i+j:i].map(k=>points[k])
   tris.push([a,b,c],[a,c,d],[a,b,d],[b,c,d])
  }
  return (x,y)=>{
   let z=-Infinity
   for(const [a,b,c] of tris){
    const u=b[0]-a[0],v=b[1]-a[1],s=c[0]-a[0],t=c[1]-a[1],det=u*t-v*s
    if(Math.abs(det)<1e-10)continue
    const f=((x-a[0])*t-(y-a[1])*s)/det,h=((y-a[1])*u-(x-a[0])*v)/det
    if(Math.min(f,h,1-f-h)>=-1e-6)z=Math.max(z,a[2]+f*(b[2]-a[2])+h*(c[2]-a[2]))
   }
   return z
  }
 }
 function settleChest(out,{breast,frame,rib,waist}){
  if(breast<=1)return
  const gain=smooth(1,3.15,breast)
  // Change the elevation of the poles independently of their pitch.
  // Balance both rails around the apex to avoid a downward-facing cone.
  for(const [i,j,slope] of facing){
   const turn=(out[i][2]-out[j][2]+slope*(out[i][1]-out[j][1]))*.5*gain
   out[i][2]-=turn
   out[j][2]+=turn
  }
  const bend=smooth(3.25,6.5,breast)
  if(!bend)return
  const front=wallDepth(out,F,false)
  for(const [i,w,dy,gap] of lowerArc){
   const q=out[i],x=Math.abs(q[0])
   q[1]-=dy*.001*frame*bend
   const depth=Math.max(front(x,q[1]),front(x*.91,q[1]+.049*frame),front(x*.93,q[1]+.075*frame))
   if(Number.isFinite(depth))q[2]+=w*bend*(depth+gap*.001*frame-q[2])
  }
  // A short thorax can send the inner return past the centre strip.
  // Preserve the rib depth and open only the lateral spacing of this rail.
  const medial=smooth(4.3,6.5,breast)*smooth(.029,.022,(out[1406][1]-out[552][1])/frame)
  const dx=Math.max(0,.78*out[552][0]-out[1406][0])*medial
  for(const [i,w] of [[1406,1],[1308,.7],[1407,.42]]){
   for(const j of twins(i))out[j][0]+=Math.sign(V[j][0])*dx*w
  }
  // Carry the fold over a broad upper abdomen without lifting the sternum.
  const pressure=smooth(.12,.78,waist-rib)*smooth(3.28,5.12,breast)*frame*.001
  for(const [i,dy,dz] of foldSupport){
   out[i][1]+=pressure*dy
   out[i][2]+=pressure*dz
  }
  for(const i of twins(1410)){
   const w=.001*smooth(3.55,4.7,breast)*smooth(6.8,5.3,breast)*frame
   out[i][1]+=6*w
   out[i][2]-=4*w
  }
  // Do not let a wide waist overtake the first ring of the attachment.
  for(const [i,j,room] of [[1410,550,.004],[1412,549,.01],[1414,548,.007]]){
   const dx=Math.max(0,Math.abs(out[j][0])+room*frame-out[i][0])
   for(const k of twins(i))out[k][0]+=Math.sign(V[k][0])*dx*smooth(3.3,4.8,breast)*(.36+.64*smooth(.32,-.08,waist-rib))
  }
 }
 // Treat the free lower surface as a family of arcs. Their common rear
 // radius is set by the trunk, without pinning any one row to the ribs.
 const padIds=[1309,1391,1392,1409,1411,1413,1415,1419,1421,1348,
  1349,1350,1366,1365,1423,1425,1362,1363,1427,1353,1361].flatMap(twins)
 const padSet=new Set(padIds)
 const padFaces=F.flatMap((f,i)=>f.some(j=>padSet.has(j))?[i]:[])
 function padMask(patch){
  const mask=new Map(padIds.map(i=>[i,1]))
  const weight=i=>+padSet.has(i)
  if(patch.front)for(const i of padFaces){
   const ring=F[i]
   if(patch.center.has(i))mask.set(patch.center.get(i),ring.reduce((w,j)=>w+weight(j),0)/4)
   for(let k=0;k<4;k++){
    const a=ring[k],b=ring[(k+1)%4]
    if(patch.mid.has(key(a,b)))mask.set(patch.mid.get(key(a,b)),(weight(a)+weight(b))*.5)
   }
  }
  return mask
 }
 function roundReturn(vertices,patch,volume,nodes,x0,y0,z0,ry,rz){
  const gain=smooth(3.52,5.08,volume)
  if(!gain)return
  const mask=padMask(patch),front=wallDepth(vertices,F,false),refined=!!patch.front
  const center=y0+ry*.064
  const scaleY=t=>1+.32*smooth(-.1,1,t)
  // Estimate the supporting cap from the actual rib and upper abdomen.
  // Work in shell coordinates so a narrow trunk can load the medial side
  // even when the widest section hangs outside its projected silhouette.
  const distances=[]
  let closest=Infinity
  for(let i=1;i<=11;i++)for(let j=-8;j<=2;j++){
   const u=i*.096-1,v=j*.092
   const z=front(x0*(1+u),center+ry*v)
   if(!Number.isFinite(z))continue
   const s=(z-z0)/rz,r=Math.hypot(u,v,s)
   if(s>=-.09)continue
   distances.push([u,v,s,r])
   closest=Math.min(closest,r)
  }
  let sx=0,sy=0,sz=0
  for(const [u,v,s,r] of distances){
   const w=smooth(.26,0,r-closest)
   sx-=u*w;sy-=v*w;sz-=s*w
  }
  const tilt=clamp(sx/Math.max(sz,1e-8),.22,1.02)
  const lift=clamp(sy/Math.max(sz,1e-8),-.06,.52)
  const normal=[tilt,lift,1].map(v=>v/Math.hypot(tilt,lift,1))
  const pressure=.105+.084*smooth(4.1,7.5,volume)+.068*smooth(1.36,.66,closest)
  const support={normal,compression:pressure,curvature:.14+.11*tilt}
  const shell=relaxVolume({load:.0062,support})
  patch.frontVolume={...shell.stats,normal}
  // Slide nearby rails toward a uniform spacing, then project them on
  // the relaxed shell. Taper to zero across the upper attachment.
  for(let step=0;step<(refined?6:3);step++){
   const moved=[]
   for(const [i,ids] of nodes){
    const p=vertices[i],a=(Math.abs(p[0])-x0)/x0,b=(p[1]-center)/ry
    const w=smooth(.88,-.46,b)*smooth(-1.14,-.54,a)*gain*(mask.get(i)||0)
    if(!w)continue
    const q=p.map((v,j)=>v+(ids.reduce((s,k)=>s+vertices[k][j],0)/ids.length-v)*(refined?.48:.07)*w)
    const X=Math.abs(q[0])-x0,Y=q[1]-center,Z=q[2]-z0,u=X/x0,v=Y/(ry*scaleY(Y/ry)),s=Z/rz
    const d=Math.hypot(u,v,s)
    const scale=clamp(shell.radius(u,v,s)*(refined?1.018:1.035)/Math.max(d,.01)-1,-.19,.23)*w*.74
    q[0]+=Math.sign(q[0])*X*scale
    q[1]+=Y*scale
    q[2]+=Z*scale
    moved.push([i,q])
   }
   for(const [i,p] of moved)vertices[i]=p
  }
  // Preserve the forward axis independently of gravitational settling.
  const slope=k=>vertices[1353][k]+vertices[1361][k]-vertices[1349][k]-vertices[1365][k]
  const pitch=clamp(slope(2)/Math.max(.0001,slope(1))+(refined?.063:.147),-.18,.18)
  for(const [i] of nodes){
   const q=vertices[i]
   q[2]-=(q[1]-y0)*pitch*smooth(.21,.88,(q[2]-z0)/rz)*gain
  }
  patch.support={mask,x0,y0,z0,ry,rz}
 }
 // Register the rear arc as a single layer. A shallow, local overlap
 // keeps the rolled underside on the trunk after subdivision.
 const supportFaces=F.flatMap((f,i)=>f.every(j=>{
  const [x,y,z]=V[j]
  return Math.abs(x)<.218&&y<1.261&&y>.829&&z>=-.028&&!padSet.has(j)
 })?[i]:[])
 function closeFold(mesh,p){
  const gain=smooth(3.98,4.86,p.breast),{patch,faces}=mesh.binding
  if(!gain||!patch?.support)return
  const {mask,x0,y0,z0,ry,rz}=patch.support,level=mesh.head.level
  const front=wallDepth(mesh.positions,mesh.f,level)
  // Each entry stores depth, mobility, local height, travel, X, Y and tangent offsets.
  const shifts=new Map(),guide=[]
  const layer=new Set(),trunk=new Set()
  const tiles=(i,group)=>{
   for(let k=0;k<(level?4:1);k++)group.add(mesh.f[level?4*i+k:i])
  }
  const tolerance=Math.min(.014*p.frame,.105*x0)
  function sample(i,weight){
   if(!weight||shifts.has(i))return
   const [x,y,z]=mesh.positions[i],a=Math.abs(x)/x0,b=(y-y0)/ry,c=(z-z0)/rz
   const w=smooth(.72,-.54,c)*smooth(1.12,.28,b)*smooth(.156,.485,a)*smooth(1.59,.86,a)*Math.pow(weight,.47)
   if(w<.001)return
   shifts.set(i,[z,w,b])
   const depth=front(Math.abs(x),y)
   if(Number.isFinite(depth)&&w>.09)guide.push([z-depth,w,b,i])
  }
  for(const i of supportFaces)for(const j of patch.tiles.get(i)||[i])tiles(j,trunk)
  for(const i of padFaces)for(const j of patch.tiles.get(i)||[i]){
   const ring=faces[j],weights=ring.map(v=>mask.get(v)||0)
   tiles(j,layer)
   for(let k=0;k<4;k++){
    if(!level){sample(ring[k],weights[k]);continue}
    const [v,e,c]=mesh.f[4*j+k]
    sample(v,weights[k])
    sample(e,(weights[k]+weights[(k+1)%4])*.5)
    if(!k)sample(c,weights.reduce((s,a)=>s+a)/4)
   }
  }
  if(!shifts.size||!guide.length)return
  // A smooth depth gradient follows the slope of the torso. Bound it
  // with all samples so the skin never caves in at one contact point.
  const press=tolerance*.397
  const reach=t=>Math.min(x0*(patch.front?.61:.82),...guide.map(([d,w,y])=>(d+press)/w+.089*x0*(t-y)**2))
  const low=reach(-.55),high=reach(.26)
  const shift=y=>low+(high-low)*smooth(-.76,.49,y)
  const margin=Math.min(0,...guide.map(([d,w,y])=>(d+tolerance)/w-shift(y)))
  const original=mesh.positions
  mesh.softContact=(a,b,posed,ratio=1)=>{
   if(trunk.has(a)){const swap=a;a=b;b=swap}
   if(!layer.has(a)||!trunk.has(b)||!a.some(i=>shifts.has(i)))return false
   if(!posed)return true
   for(const i of a)for(const j of b){
    const len=(v)=>Math.hypot(v[i][0]-v[j][0],v[i][1]-v[j][1],v[i][2]-v[j][2])
    if(Math.abs(len(original)-len(posed)/ratio)>tolerance*1.3)return false
   }
   return true
  }
  // Restrict retries to the affected band. A bad corner can be released
  // locally without moving a whole row off the body.
  const adjacent=new Set()
  for(const face of layer)for(const i of face)adjacent.add(i)
  const neighborhood=mesh.f.filter(f=>trunk.has(f)||f.some(j=>adjacent.has(j)))
  const band={...mesh,f:neighborhood,regions:neighborhood.map(()=>'body')}
  for(const row of shifts.values())row.push((shift(row[2])+margin)*gain*row[1])
  // Spread the loaded part in the two directions tangent to the cap.
  // Ease the remaining normal distance into a shallow footprint. Pin both
  // the outer silhouette and the strip over the sternum.
  const {normal,compression}=patch.frontVolume
  const [nx,ny,nz]=normal
  const active=smooth(4.18,5.34,p.breast)*(level?.74:1)
  let cx=0,cy=0,cz=0,total=0
  for(const [d,w,y,i] of guide){
   const q=mesh.positions[i],z=q[2]-(shift(y)+margin)*gain*w
   const k=smooth(x0*.23,-press,d+z-q[2])*w
   cx+=Math.abs(q[0])*k;cy+=q[1]*k;cz+=z*k;total+=k
  }
  if(total>0){cx/=total;cy/=total;cz/=total}
  for(const [i,row] of shifts){
   const [x,y,z]=mesh.positions[i],w=row[1]
   const u=(Math.abs(x)-cx)/x0,v=(y-cy)/ry,s=(z-row[3]-cz)/rz
   const h=u*nx+v*ny+s*nz
   const stress=active*smooth(1.02,.12,Math.hypot(u,v,s))*smooth(.074,.54,w)
   const amount=stress*compression*.62
   const dx=x0*(u-h*nx)*amount*Math.sign(x),dy=ry*(v-h*ny)*amount
   const wall=front(Math.abs(x+dx),y+dy)
   const spread=rz*(s-h*nz)*amount
   const gap=z-row[3]+spread-wall
   const width=x0*.48
   const t=clamp((gap+press)/width,0,1)
   const flat=stress*width*t*(1-t)*(1-t)
   row[3]=Math.min(z-wall+tolerance,row[3]+flat-spread)
   row.push(x,y,dx,dy)
  }
  for(let pass=0;pass<=11;pass++){
   for(const [i,[z,,,move,x,y,dx,dy]] of shifts){
    const q=mesh.positions[i]
    q[0]=x+(pass===11?0:dx)
    q[1]=y+(pass===11?0:dy)
    q[2]=z-(pass===11?0:move)
   }
   if(pass===11)break
   const blocked=new Set()
   const failed=unsafe(band,({type,ids,other})=>{
    for(const f of [ids,other])if(f)for(const i of f)if(shifts.has(i))blocked.add(i)
   })
   if(!failed)break
   if(!blocked.size)break
   for(const i of blocked){
    const row=shifts.get(i),shrink=pass>=6?0:.71
    row[3]*=shrink;row[6]*=shrink;row[7]*=shrink
   }
  }
  let nearest=Infinity,slip=0,touch=0
  for(const [i,[,,,,x,y]] of shifts){
   const q=mesh.positions[i]
   for(let k=0;k<3;k++)mesh.v[i][k]=(q[k]-mesh.offset[k])/mesh.scale
   const gap=q[2]-front(Math.abs(q[0]),q[1])
   if(gap<=0)touch++
   nearest=Math.min(nearest,gap)
   slip=Math.max(slip,Math.hypot(q[0]-x,q[1]-y))
  }
  mesh.seating={nearest,touch,slip,tolerance}
 }
 // The compact posterior pad rests on a softer layer that wraps the
 // greater trochanter and tapers along the upper thigh. Keep the medial
 // leg, knee, groin and waist out of the lateral displacement.
 const seat=V.map(([x,y,z])=>{
  const u=Math.abs(x),t=y-.950
  const arc=smooth(.755,.945,y)*smooth(1.168,.956,y)
  const w=arc*smooth(-.028,-.088,z)*smooth(.2,.105,u)*(.47+.53*smooth(.013,.068,u))
  const cheek=smooth(.038,.143,u)*smooth(.217,.153,u)*smooth(-.018,-.108,z)
  const layer=smooth(.538,.854,y)*smooth(1.15,.921,y)*smooth(.211,.191,u)
  const flank=smooth(.084,.182,u)*(.88+.12*smooth(.067,-.02,z))
  const back=smooth(.015,-.078,z)*(.37+.63*smooth(.008,.069,u))
  const dx=.0108*cheek*arc+.0125*flank*layer
  const dy=(.135*Math.max(0,t)+.091*Math.min(0,t)-.002)*w-.0030*layer*back
  const dz=-.019*w-.022*back*layer+.0027*flank*layer*smooth(.009,.063,z)
  return [dx,dy,dz]
 })
 const fairWeights=V.map(([x,y])=>smooth(1.52,1.466,y)*smooth(.11,.23,y)*
   (1-smooth(.4,.479,Math.abs(x)))*(.22+.23*smooth(.95,1.11,y)))
 const fairGain=(i,k)=>sternum[i]?0:fairWeights[i]*(k===0?smooth(0,.046,Math.abs(V[i][0])):1)
 function deform(p,samples){
  const {torso,frame,neck,arm,leg,hand,foot,shoulder,pelvis,rib,waist}=p
  const flank=smooth(1.15,1.90,pelvis)*smooth(1.14,1.80,p.legWidth*p.thighWidth)
  const beyond=Math.max(0,p.glutes-2.5)
  const pad=(Math.min(p.glutes,2.5)-1+beyond/(1+.48*beyond))*Math.sqrt(pelvis)
  const breadth=Math.max(0,pelvis-1.08)
  const drop=(neck-1)*.064
  const vertex=([sx,y,z],i)=>{
   if(y>=1.525)return V[i]
   const sign=Math.sign(sx),x=Math.abs(sx)
   let X=x,Y=y,Z=z
   const distal=smooth(.193,.23,x)
   const armBlend=smooth(.91,.945,y)*distal+smooth(.133,.207,x)*smooth(1.16,1.32,y)*(1-distal)
   const neckBlend=smooth(1.525,1.454,y)
   const mid=smooth(1.31,1.46,y),lower=smooth(1.16,.949,y)
   const chest=smooth(1.153,1.304,y)
   const waistDelta=(waist-1)*(1-lower)*(1-chest)
   const width=1+(waistDelta+(rib-1)*chest*(1-mid)+(shoulder-1)*mid+(pelvis-1)*lower)*neckBlend
   const [small,normal,large]=keys[i],full=p.breast>1
   const mix=full?(p.breast-1)/2.5:1-p.breast
   const end=full?large:small
   // Continue past the final key without reversing the widening curve.
   const lateral=mix>1?1+.44*(mix-1)/(1+1.6*(mix-1)):full?mix*(1+.56*(1-mix)):mix
   const dx=normal[0]+lateral*(end[0]-normal[0])
   const dy=normal[1]+lateral*(end[1]-normal[1])
   const dz=normal[2]+mix*(end[2]-normal[2])
   // Size the underlying rib arc first. The tissue is a displacement from
   // that surface in cage space. Its added span and depth are independent
   // of rib width, so the outer wall can extend beyond the rib silhouette.
   const outward=sign*(dx-small[0])
   // At a narrow sternum, limit only the inward travel to available room.
   X=(x+sign*small[0])*width+outward*(outward<0?Math.min(1,width):1)
   // The socket and upper arm travel with the shoulder. Blending
   // the axillary fold into rib width instead translates the arm
   // pivot while its shaft stays fixed, pinching a lowered A arm.
   // Keep the anterior soft layer and sagittal rib depth independent.
   const socket=smooth(.054,.107,x)*smooth(1.253,1.367,y)*smooth(.077,.046,z)
   X+=x*socket*(1-mid)*neckBlend*(shoulder-rib)
   Z+=(z+small[2]-.007)*(width-1-.58*waistDelta)*(1-.7*mid)+dz
   Y+=dy
   // Continue the full key into very broad silhouettes. Evaluate the
   // falloff before applying rib width so the centre strip stays fixed.
   // Carry the lower arc forward as it descends to clear the abdomen.
   if(full&&mix>1&&x>ribStrip&&x<.129&&y>1.248&&y<1.424&&z>.03){
    const t=(p.breast-3.5)/3.5,growth=1.27*t*t/(.27+t*t)
    const flow=growth*smooth(.096,.17,z+dz)*smooth(ribStrip,.045,x)
    X+=flow*(x+sign*dx)*.91
    const goal=fullProfile[i]
    if(goal){
     const settle=1-(1-Math.min(t,1))**2
     Y+=growth*(goal[0]-y-large[1])-settle*(dy-large[1])
     Z+=growth*(goal[1]-z-large[2])-settle*(dz-large[2])
    }
   }
   // Widening the pelvis adds depth at a diminishing rate. The
   // glute control supplies the remaining posterior curvature.
   Z-=(z-.007)*lower*.78*breadth*breadth/(.16+breadth)*smooth(.823,.965,y)
   // Translate each leg from the hip, then resize around its own axis.
   const separate=smooth(.87,.69,y)
   const axis=.106+.007*smooth(.58,.34,y)
   const ankle=smooth(.182,.077,y)
   // Sample the unscaled limb so the knee stays on the joint after length edits.
   const thigh=smooth(.515,.69,y),shin=smooth(.49,.335,y)
   const localLeg=thigh*(p.thighWidth-1)+(1-thigh-shin)*(p.kneeWidth-1)+shin*(p.shinWidth-1)
   // Follow the inclined ankle rings and fade out before the instep.
   const ankleY=y-.21*(z+.004)
   const cuff=smooth(.275,.139,ankleY)*smooth(.047,.108,ankleY)
   const radius=(1-ankle)*(p.legWidth-1)+ankle*(foot-1)
    +p.legWidth*(1-ankle)*(1-cuff)*localLeg
    +(p.legWidth*(1-ankle)+ankle*foot)*cuff*(p.ankleWidth-1)
   const shift=(pelvis-1)*axis*(1-.39*smooth(.78,.45,y))
   const z0=.013-.032*smooth(.52,.37,y)+.015*smooth(.32,.12,y)
   // Compress the medial displacement when the available space between
   // the legs is narrow. Keep the inner silhouette away from the centre.
   const neutral=x*(1+shift/axis),delta=(x-axis)*(radius-shift/axis)
   const inner=delta<0&&x<axis?neutral/(1-delta/Math.max(.0001,neutral)):neutral+delta
   X+=(inner-X)*separate
   Z+=(z+(z-z0)*radius-Z)*separate
   // Vary the frontal leg line independently of knee thickness. Move
   // complete rings along a smooth arc, with fixed hip and ankle pivots.
   // Ease the inner edge into the available gap near the midline.
   if(p.kneeSpacing!==1&&y<.84&&y>.135){
    const slide=.067*(p.kneeSpacing-1)*smooth(.84,.514,y)*smooth(.135,.478,y)
    const gap=Math.max(.00001,X-.003)
    X+=slide>=-.77*gap?slide:-gap*(1-.23/(1+(-slide/gap-.77)/.23))
   }
   if(flank&&y<.98)Z-=(z-z0)*flank*.42*(radius-1)*smooth(.43,.665,y)*smooth(.94,.755,y)
   if(flank&&y<1.12&&x<.21){
    // With both a broad pelvis and a full upper leg, carry the arc
    // through the greater trochanter. Leave the medial line closer to
    // the pelvic axis instead of separating both legs by the full span.
    const side=smooth(.086,.172,x),root=smooth(1.10,.87,y)
    X/=1+.57*flank*(1-side)*root*smooth(.34,.735,y)
    X+=flank*side*smooth(1.12,1.001,y)*(.025*smooth(.53,.704,y)*(1-smooth(.693,.897,y))-.032*smooth(.822,.982,y))
   }
   X+=seat[i][0]*pad
   Y+=seat[i][1]*pad
   // Round the flanks of very wide silhouettes over a longer vertical arc.
   if(x<.21&&y>.51&&y<1.14){
    const fullness=smooth(1.52,2.56,pelvis)*smooth(.075,.176,x)
    Y+=fullness*(.008*smooth(.863,.972,y)*smooth(1.14,1.014,y)
     -.022*smooth(.51,.725,y)*smooth(.905,.755,y))
   }
   Z+=seat[i][2]*pad
   // A pair of adjacent integrated ramps shares a tangent at each joint.
   // Translate everything distal to the joint, including the rigid hand or foot.
   Y-=(torso-1)*span(1.46-y,.055,.593,.054)+(leg-1)*span(.91-y,.036,.811,.068)
    +leg*((p.thigh-1)*span(.91-y,.036,.407,.068)+(p.shin-1)*span(.91-y,.407,.811,.068))
   Y+=(foot-1)*(y-.082)*ankle
   if(armBlend){
    // Stretch along the arm rather than widening it about the torso.
    const u=(x-.147)*.748+(1.421-y)*.664
    const stretch=(arm-1)*span(u,.044,.454,.044)
     +arm*((p.upperArm-1)*span(u,.044,.226,.044)+(p.forearm-1)*span(u,.226,.454,.044))
    const end=smooth(.406,.478,u)
    const normal=(x-.147)*.664-(1.421-y)*.748
    const elbow=smooth(.157,.292,u)
    const localArm=(1-elbow)*(p.upperArmWidth-1)+elbow*(p.forearmWidth-1)
    const wrist=smooth(.32,.434,u)*smooth(.505,.449,u)
    const thick=(p.armWidth-1)*(1-end)
    const local=p.armWidth*(1-end)*(1-wrist)*localArm*smooth(.004,.09,u)
     +(p.armWidth*(1-end)+hand*end)*wrist*(p.wristWidth-1)
    const radial=normal*thick+(normal+.004*smooth(.23,.42,u))*local
    const ax=x+.147*(shoulder-1)+.748*stretch+.664*radial+(x-.489)*(hand-1)*end
    const ay=y-.664*stretch+.748*radial+(y-1.116)*(hand-1)*end
    const az=z+(z+.017-.026*smooth(.2,.46,u))*(thick+local)+(z-.009)*(hand-1)*end
    X+=(ax-X)*armBlend;Y+=(ay-Y)*armBlend;Z+=(az-Z)*armBlend
   }
   const g=1+(frame-1)*neckBlend
   return [sign*X*g,1.525+(Y-1.525-drop*neckBlend)*g,-.024+(Z+.024)*g]
  }
  // Sparse predictions guide inverse fitting. Check the solved proportions
  // again on the faired, welded surface before accepting any result.
  if(samples){
   const row=[]
   for(const i of samples)row[i]=vertex(V[i],i)
   return row
  }
  // Fair displacements, keeping the original surface detail and joint loops.
  let out=V.map(vertex)
  for(let pass=0;pass<3;pass++)out=out.map((q,i)=>{
   if(!fairWeights[i]||sternum[i])return q // No diffusion from the moving slopes into the rib strip.
   const ids=[...adj[i]]
   return q.map((v,k)=>{
    const gain=fairGain(i,k)
    const g=1+(frame-1)*smooth(1.525,1.454,V[i][1])
    return v+gain*(g*V[i][k]-v+ids.reduce((a,j)=>a+out[j][k]-g*V[j][k],0)/ids.length)
   })
  })
  settleChest(out,p)
  return out
 }

 // The widest point migrates from a vertex to the neighbouring edge
 // and face centres as volume increases. Carry all three through the
 // subdivision and fairing stencils, including in the inverse solve.
 function section(i,j,other,k){
  const f=F.findIndex(face=>[i,j,other].every(v=>face.includes(v)))
  const corner=F[f].findIndex((a,c)=>[i,j].includes(a)&&[i,j].includes(F[f][(c+1)%4]))
  const weights=[[i],[j],[i,j],F[f]].map(ids=>sectionStencil(ids,k))
  function extent(mesh,index){
   const tiles=mesh.binding.patch?.tiles.get(f)
   if(tiles){
    let limit=-Infinity
    for(const u of tiles)for(let step=0;step<(mesh.head.level?4:1);step++){
     const face=mesh.f[mesh.head.level?4*u+step:u]
     for(const v of face)limit=Math.max(limit,mesh.positions[v][k])
    }
    return limit
   }
   if(!mesh.head.level)return Math.max(mesh.positions[index[i]][k],mesh.positions[index[j]][k])
   const [,edge,face]=mesh.f[f*4+corner]
   return Math.max(...[index[i],index[j],edge,face].map(v=>mesh.positions[v][k]))
  }
  return {extent,weights,k,i}
 }
 function sectionStencil(ids,k){
  const add=(m,j,a)=>m.set(j,(m.get(j)??0)+a)
  const ring=F.filter(f=>ids.every(i=>f.includes(i)))
  let weights=new Map()
  if(ids.length===1){
   const i=ids[0],n=adj[i].size
   if(ring.length!==n)throw Error('Section requires an interior loop.')
   add(weights,i,(n-2)/n)
   for(const j of adj[i])add(weights,j,1/(n*n))
   for(const face of ring)for(const j of face)add(weights,j,1/(4*n*n))
  }else{
   if(ids.length===2)for(const j of ids)add(weights,j,.25)
   for(const face of ring)for(const j of face)add(weights,j,ids.length===2?1/16:1/4)
  }
  for(let pass=0;pass<3;pass++){
   const prior=new Map()
   for(const [j,a] of weights){
    const gain=fairGain(j,k)
    add(prior,j,a*(1-gain))
    for(const id of adj[j])add(prior,id,a*gain/adj[j].size)
   }
   weights=prior
  }
  return weights
 }
 const sections=[[section(1419,1421,1362,0),section(1419,1363,1362,0)],
                 [section(1425,1365,1349,2),section(1425,1423,1353,2)]]
 const sectionIds=new Set(sections.flat().flatMap(s=>s.weights.flatMap(m=>[...m.keys()])))
 const outerSpan=(mesh,index)=>sections.map(group=>Math.max(...group.map(s=>s.extent(mesh,index))))
 function volumeResponse(p){
  const evaluator=t=>{
   const row=deform({...p,breast:t},sectionIds)
   const project=(m,k)=>Array.from(m,([i,w])=>row[i][k]*w).reduce((a,b)=>a+b,0)
   return sections.map(group=>Math.max(...group.map(({weights,i,k})=>Math.max(...weights.map(m=>project(m,k)))-row[i][k])))
  }
  const base=evaluator(p.breast)
  return t=>evaluator(t).map((v,i)=>v-base[i])
 }

 // A few base quads have a nearly straight or reflex corner. Restore
 // a small positive turn locally, without shrinking the surrounding loop.
 function fairCorners(v,faces,anchors){
  const sub=(a,b)=>a.map((x,k)=>x-b[k])
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  for(const face of faces){
   const q=face.map(i=>v[i])
   const n=cross(sub(q[2],q[0]),sub(q[3],q[1]))
   const margin=.016*dot(n,n)
   for(let j=0;j<4;j++){
    const a=q[(j+3)%4],b=q[(j+1)%4],dir=cross(sub(b,a),n)
    const turn=dot(sub(q[j],a),dir)
    if(turn<margin){
     // Keep the full subdivision stencil over the sternum at rib depth.
     // A medial rail may slide sideways, but never cross the centre.
     const id=face[j]
     if(anchors?.[id]){
      if(Math.abs(dir[0])<1e-9)continue
      const x=q[j][0]+(margin-turn)/dir[0]
      if(x*V[id][0]>0&&Math.abs(x-q[j][0])<.006)v[id]=[x,q[j][1],q[j][2]]
      continue
     }
     const step=(margin-turn)/Math.max(1e-18,dot(dir,dir))
     v[face[j]]=q[j].map((x,k)=>x+dir[k]*step)
    }
   }
  }
 }
 // Split only the stretched patches. Complete the surrounding strip in
 // pairs so each transition face has zero, two or four split edges.
 // Mirroring the same routes keeps poles in corresponding locations.
 function volumePlan(seeds,minY,maxY){
  const sources=new Set(seeds),cuts=new Set(),allowed=new Set()
  const edges=i=>F[i].map((v,j)=>key(v,F[i][(j+1)%4]))
  for(const [i,f] of F.entries()){
   if(!f.every(j=>V[j][0]>=.005&&V[j][0]<.224&&V[j][1]>minY&&V[j][1]<maxY))continue
   allowed.add(i)
   if(f.every(j=>V[j][0]>.015)&&f.some(j=>sources.has(j))){
    for(const e of edges(i))cuts.add(e)
   }
  }
  const odd=new Set([...allowed].filter(i=>edges(i).filter(e=>cuts.has(e)).length%2))
  while(odd.size){
   const first=odd.values().next().value,queue=[first],via=new Map([[first,null]])
   let end
   for(const i of queue){
    if(i!==first&&odd.has(i)){end=i;break}
    for(const e of edges(i)){
     if(cuts.has(e))continue
     const n=pair.get(e).find(([j])=>i!==j)?.[0]
     if(!allowed.has(n)||via.has(n))continue
     via.set(n,[i,e]);queue.push(n)
    }
   }
   if(end===undefined)throw Error('Unpaired patch boundary '+first)
   odd.delete(first);odd.delete(end)
   while(end!==first){
    const [prior,e]=via.get(end)
    cuts.add(e);end=prior
   }
  }
  for(const e of [...cuts]){
   const a=Math.floor(e/N),b=e%N
   cuts.add(key(twins(a)[1],twins(b)[1]))
  }
  const patch=[]
  F.forEach((f,i)=>{
   const sides=edges(i).map(e=>cuts.has(e))
   const n=sides.filter(Boolean).length
   if(!n)return
   if(n!==2&&n!==4)throw Error('Incomplete patch '+i)
   const start=n===4?0:sides.findIndex((v,k)=>v&&!sides[(k+3)%4])
   const ring=[0,1,2,3].map(k=>f[(start+k)%4])
   patch.push({i,ring,kind:n===4?'quad':sides[(start+1)%4]?'corner':'across'})
  })
  return patch
 }
 const frontPatch=volumePlan([1424,1422,1361,1353,1362,1363,1427,1425,1423,1421,1419,
  1348,1365,1349,1366,1350,1409,1411,1413,1392],1.17,1.481)
 const rearPatch=volumePlan([1455,1456,1457,1458,1459,1460,1461,1462,1463,565,570],.705,1.16)

 // Evaluate just the local control points and edge samples on a
 // Catmull-Clark step, so changing density preserves measured extents.
 function patchExtent(faces,v){
  const around=new Map(),edge=new Map()
  const put=(m,id,p)=>{if(!m.has(id))m.set(id,[]);m.get(id).push(p)}
  let side=0,front=-Infinity,back=Infinity
  function include(x,z){side=Math.max(side,x);front=Math.max(front,z);back=Math.min(back,z)}
  for(const f of faces){
   const p=[0,0]
   for(const i of f){p[0]+=v[i][0]*.25;p[1]+=v[i][2]*.25}
   include(...p)
   for(let j=0;j<4;j++){
    const a=f[j],b=f[(j+1)%4]
    put(around,a,[v[b],p])
    put(edge,Math.min(a,b)*v.length+Math.max(a,b),[a,b,p])
   }
  }
  for(const [i,list] of around){
   const n=list.length
   if(n<3)continue
   let x=v[i][0]*(1-2/n),z=v[i][2]*(1-2/n)
   for(const [q,p] of list){x+=(q[0]+p[0])/(n*n);z+=(q[2]+p[1])/(n*n)}
   include(x,z)
  }
  for(const list of edge.values())if(list.length===2){
   const [[a,b,p],[,,q]]=list
   include((v[a][0]+v[b][0]+p[0]+q[0])*.25,(v[a][2]+v[b][2]+p[1]+q[1])*.25)
  }
  return {side,front,back}
 }
 // Fit each posterior lobe to a loaded shell. The greater trochanter,
 // gluteal fold and upper pelvic ring size it in the fitted body's space.
 // Local +Z points back here. Follow the curved pelvic support, allowing
 // the free half to descend while the contact half spreads.
 const rearIds=[...new Set(rearPatch.flatMap(({ring})=>ring))]
 function settleSeat(vertices,rest,nodes,patch,size,refined){
  const peak=Math.min(vertices[1460][2],vertices[565][2])
  const side=vertices[483],outer=vertices[1461],upper=vertices[521],root=vertices[1468]
  const gain=smooth(1.08,3.35,size)
  const x0=.495*side[0],baseY=(vertices[565][1]+vertices[1460][1])*.5
  const y0=baseY+.06*(baseY-root[1])*gain
  const rx=Math.max(x0*1.065,(outer[0]-x0)*.9)
  const ry=Math.max((y0-root[1])*(1+.163*gain),(upper[1]-y0)*.52)
  const rz=Math.max((-peak+root[2])*.973,-peak*.34)
  const z0=peak+rz
  if(!(rx>0&&ry>0&&rz>0))return
  const tilt=clamp((outer[2]-peak)/rx,.1,.58)
  const normal=[tilt,.11,1].map(v=>v/Math.hypot(tilt,.11,1))
  const support={normal,compression:.087+.134*gain,curvature:.106+.13*tilt}
  const shell=relaxVolume({load:.004+.003*gain,attach:.56,support})
  patch.rearVolume={...shell.stats,normal}
  const delta=[]
  for(const [i] of nodes){
   const [x,y,z]=rest[i],q=vertices[i]
   const upperScale=1+smooth(-.19,.86,(q[1]-y0)/ry)*clamp((upper[1]-y0)/ry-1,.29,.96)
   const a=(Math.abs(q[0])-x0)/rx,b=(q[1]-y0)/(ry*upperScale),c=(z0-q[2])/rz
   const r=Math.hypot(a,b,c)
   const w=smooth(-.026,-.089,z)*smooth(.009,.054,Math.abs(x))*smooth(.825,.885,y)*smooth(1.121,1.033,y)
   if(!w||r<.1)continue
   const goal=shell.radius(a,b,c)*(1+.036*smooth(.42,-.12,c))
   const scale=clamp(goal/r-1,-.19,.24)*w*(.55+.41*gain)*(refined?1:.79)
   delta.push([i,[Math.sign(x)*a*rx*scale,(q[1]-y0)*scale,c*(-rz)*scale]])
  }
  // Diffuse the offset into the adjacent rails before refitting the skin.
  const shifts=new Map(delta)
  for(let pass=0;pass<3;pass++){
   const tmp=[]
   for(const [i,ids] of nodes)if(shifts.has(i)){
    const d=shifts.get(i)
    const q=d.map((v,k)=>.36*v+.64*ids.reduce((s,j)=>s+(shifts.get(j)?.[k]||0),0)/ids.length)
    tmp.push([i,q])
   }
   for(const [i,q] of tmp)shifts.set(i,q)
  }
  for(const [i,d] of shifts)for(let k=0;k<3;k++)vertices[i][k]+=d[k]
 }
 // Each core gets two crossing families of new quad rails. The transition
 // uses pairs of edge midpoints. No hanging vertices or seam splits.
 function refineVolume(plan,vertices,faces,rest,patch,volume=1){
  const level=.75
  const goal=patchExtent(plan.map(({i})=>F[i]),vertices)
  const centres=new Map(),inner=new Map()
  const mean=pts=>[0,1,2].map(k=>pts.reduce((s,p)=>s+p[k],0)/pts.length)
  const blend=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t)
  const center=i=>{
   if(!centres.has(i))centres.set(i,mean(F[i].map(j=>vertices[j])))
   return centres.get(i)
  }
  const add=(v,source)=>{
   rest.push(mean(source.map(i=>V[i])))
   return vertices.push(v)-1
  }
  const cut=(a,b)=>{
   const id=key(a,b)
   if(!patch.mid.has(id)){
    const ends=[vertices[a],vertices[b]]
    const point=mean([...ends,...pair.get(id).map(([f])=>center(f))])
    patch.mid.set(id,add(blend(mean(ends),point,level),[a,b]))
   }
   return patch.mid.get(id)
  }
  for(const {i,ring,kind} of plan){
   const [a,b,c,d]=ring,m=cut(a,b)
   let tiles
   if(kind==='across'){
    const n=cut(c,d)
    tiles=[[a,m,n,d],[m,b,c,n]]
   }else{
    const n=cut(b,c),q=add(center(i),ring)
    patch.center.set(i,q)
    if(kind==='corner')tiles=[[a,m,q,d],[m,b,n,q],[q,n,c,d]]
    else{
     const r=cut(c,d),s=cut(d,a)
     tiles=[[a,m,q,s],[b,n,q,m],[c,r,q,n],[d,s,q,r]]
     for(const v of ring){
      if(!inner.has(v))inner.set(v,[])
      inner.get(v).push(center(i))
     }
    }
   }
   faces[i]=tiles[0]
   patch.tiles.set(i,[i,...tiles.slice(1).map(tile=>faces.push(tile)-1)])
  }
  // Pre-fair the core using the same neighbourhood as the next global
  // Catmull-Clark pass. Leave the outside ring and skeletal markers in place.
  const edits=[]
  for(const [i,points] of inner){
   const n=adj[i].size
   if(points.length!==n||sternum[i])continue
   const target=mean([...points,...[...adj[i]].map(j=>vertices[j])])
   edits.push([i,blend(vertices[i],target,level*2/n)])
  }
  for(const [i,p] of edits)vertices[i]=p
  // Redistribute narrow rails and fair changes in curvature
  // along the two sides of a patch, without shrinking the whole torso.
  const band=new Map()
  for(const {i} of plan)for(const j of patch.tiles.get(i)){
   const ring=faces[j]
   for(let k=0;k<4;k++){
    const v=ring[k]
    if(!band.has(v))band.set(v,new Set())
    const items=band.get(v);items.add(ring[(k+1)%4]);items.add(ring[(k+3)%4])
   }
  }
  const nodes=[]
  for(const [i,ids] of band){
   if(i<N&&(!inner.has(i)||sternum[i]||inner.get(i).length!==adj[i].size))continue
   nodes.push([i,[...ids],vertices[i]])
  }
  if(plan===rearPatch)settleSeat(vertices,rest,nodes,patch,volume,true)
  const count=plan===rearPatch?1:4
  for(let step=0;step<count;step++){
   const delta=nodes.map(([i,ids,anchor])=>{
    const p=vertices[i],next=mean(ids.map(j=>vertices[j]))
    return blend(blend(p,next,.4),anchor,.106)
   })
   for(let j=0;j<nodes.length;j++)vertices[nodes[j][0]]=delta[j]
  }
  // Carry slope changes past lower-pole quads and their transition ring.
  if(plan===rearPatch){
   const work=[]
   for(const [i,jj] of band){
    if((i<N&&jj.size<adj[i].size)||jj.size<3)continue
    const [x,y,z]=rest[i]
    const k=smooth(-.043,-.09,z)*smooth(.81,.88,y)*smooth(1.131,1.025,y)*smooth(.018,.064,Math.abs(x))*.44
    if(!k)continue
    work.push([i,blend(vertices[i],mean([...jj].map(j=>vertices[j])),k)])
   }
   for(const [i,q] of work)vertices[i]=q
  }
  // Restore the silhouettes lost to fairing. Keep the support rails
  // stationary and correct the pitch of the moving front section.
  const fitted=patchExtent(plan.flatMap(({i})=>patch.tiles.get(i)).map(i=>faces[i]),vertices)
  if(plan===frontPatch){
   const delta=k=>vertices[1353][k]+vertices[1361][k]-vertices[1349][k]-vertices[1365][k]
   const pitch=clamp(delta(2)/Math.max(1e-7,delta(1))+.072,-.16,.16)
   const y0=.5*(vertices[1423][1]+vertices[1425][1])
   const depth=fitted.front-vertices[1309][2]
   for(const [i] of nodes){
    const q=vertices[i],x=Math.abs(q[0])/fitted.side,z=(fitted.front-q[2])/Math.max(1e-6,depth)
    q[0]+=Math.sign(q[0])*(goal.side-fitted.side)*smooth(.38,.91,x)*smooth(1.86,1.21,z)
    q[2]+=(goal.front-fitted.front-(q[1]-y0)*pitch)*smooth(.79,.12,z)
   }
   // Redistribute the free surface around each suspended mass. Keep
   // contact, the medial walls and the upper attachment out of the solve.
   const x0=goal.side*.5
   const ry=Math.max(y0-vertices[1411][1],x0*.828)
   const rz=Math.max((goal.front-vertices[550][2])*.486,x0*.61)
   const z0=goal.front-rz
   roundReturn(vertices,patch,volume,nodes,x0,y0,z0,ry,rz)
   // Relax the boundary of the radial correction without flattening the pole.
   const moved=nodes.map(([i,ids])=>blend(vertices[i],mean(ids.map(j=>vertices[j])),.38))
   for(let j=0;j<nodes.length;j++)vertices[nodes[j][0]]=moved[j]
   // A single compensating translation over each outer arc makes
   // the switch to denser quads continuous in the measured dimensions.
   const polished=patchExtent(plan.flatMap(({i})=>patch.tiles.get(i)).map(i=>faces[i]),vertices)
   for(const [i] of nodes){
    const q=vertices[i],x=Math.abs(q[0])/polished.side
    q[0]+=Math.sign(q[0])*(goal.side-polished.side)*smooth(.55,.89,x)
    q[2]+=(goal.front-polished.front)*smooth(.67,.14,(polished.front-q[2])/rz)
   }
  }else{
   for(const [i] of nodes){
    const q=vertices[i]
    q[2]+=(goal.back-fitted.back)*smooth(.45,.94,q[2]/Math.min(-1e-7,fitted.back))
   }
  }
 }

 // Fair the original cage before allocating denser rails. Apply tension
 // across the greater trochanter without changing the inner leg or knee.
 const seatBand=V.flatMap(([x,y,z],i)=>{
  const u=Math.abs(x)
  if(y<.56||y>1.17||u>=.21)return []
  const side=smooth(.088,.15,u)*smooth(.56,.765,y)*smooth(1.17,1.01,y)
  const back=smooth(.008,-.062,z)*smooth(.68,.827,y)*smooth(1.155,1.009,y)*smooth(.012,.065,u)
  const weight=Math.max(.35*side,.85*back)
  return weight>0?[[i,weight,[...adj[i]]]]:[]
 })
 function fairSeat(vertices,p){
  const gain=Math.max(smooth(1.02,2.71,p.glutes),smooth(1.13,1.90,p.pelvis))
  if(!gain)return
  const peak=()=>Math.min(...seatBand.map(([i])=>vertices[i][2]))
  const goal=peak()
  for(let it=0;it<3;it++){
   const offsets=[]
   for(const [i,weight,ids] of seatBand){
    const q=vertices[i],s=[0,0,0]
    let sum=0
    for(const j of ids){
     const u=vertices[j],w=1/Math.max(.0001,Math.hypot(q[0]-u[0],q[1]-u[1],q[2]-u[2]))
     for(let k=0;k<3;k++)s[k]+=w*(u[k]-q[k])
     sum+=w
    }
    offsets.push([i,s.map(a=>a*.465*gain*weight/sum)])
   }
   for(const [i,d] of offsets)for(let k=0;k<3;k++)vertices[i][k]+=d[k]
  }
  const depth=peak(),delta=goal-depth
  for(const [i,w] of seatBand){
   const q=vertices[i]
   q[2]+=delta*smooth(.16,.98,q[2]/Math.min(-1e-7,depth))*w
  }
 }
 const seatSize=v=>[Math.max(...[4,12,1441,1449].map(i=>v[i][0])),Math.min(v[1460][2],v[565][2])]
 // Measure curvature over an area rather than one edge. A weighted
 // quadratic fitted in the tangent plane follows the round profile without
 // imprinting the border between dense and coarse quads on the soft layer.
 function polishSeat(vertices,rest,faces,p,anchor,mesh){
  const gain=Math.max(smooth(1,2.3,p.glutes),smooth(1.1,1.9,p.pelvis))
  if(!gain)return
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const unit=v=>{const d=Math.max(1e-9,Math.sqrt(dot(v,v)));return v.map(x=>x/d)}
  const support=p.frame*(.153+.049*clamp(p.pelvis-1,-.42,1.88))
  const ranges=[support,.165*p.frame*Math.max(.76,Math.min(1.28,(p.leg+p.torso)/2)),support]
  const points=[],indices=new Map()
  function add(i,[x,y,z],list){
   const u=Math.abs(x)
   if(y<.487||y>1.21||u>.211)return
   const side=smooth(.062,.143,u)*smooth(.587,.77,y)*smooth(1.15,.993,y)
   const back=smooth(.035,-.064,z)*smooth(.628,.79,y)*smooth(1.152,1.026,y)*smooth(.009,.061,u)
   const weight=Math.max(side,back)*gain
   const pt={i,weight,side:Math.sign(x)}
   list.push(pt)
   return pt
  }
  for(const [i,r] of rest.entries()){const pt=add(i,r,points);if(pt)indices.set(i,pt)}
  const target=mesh?mesh.positions:vertices
  const field=mesh?[]:points
  if(mesh){
   const seen=new Set()
   for(let i=0;i<faces.length&&mesh.regions[i*4]==='body';i++){
    const f=faces[i]
    if(!f.some(i=>indices.has(i)))continue
    for(let j=0;j<4;j++){
     const [a,b,c]=mesh.f[i*4+j]
     if(!seen.has(a)){add(a,rest[f[j]],field);seen.add(a)}
     if(!seen.has(b)){add(b,rest[f[j]].map((x,k)=>(x+rest[f[(j+1)%4]][k])/2),field);seen.add(b)}
     if(!j)add(c,rest[f[0]].map((x,k)=>f.reduce((s,i)=>s+rest[i][k],0)/4),field)
    }
   }
  }
  const band=faces.filter(f=>f.some(i=>indices.has(i)))
  const terms=[0,0,0,0,0,1,0],mat=new Float64Array(42)
  for(let pass=0;pass<(mesh?1:2);pass++){
   for(const q of points){
    q.v=vertices[q.i].map((a,k)=>a/ranges[k])
    q.n=[0,0,0]
   }
   for(const [a,b,c,d] of band){
    const u=vertices[a].map((s,k)=>(s-vertices[c][k])/ranges[k])
    const v=vertices[b].map((s,k)=>(s-vertices[d][k])/ranges[k])
    const n=cross(u,v)
    for(const i of [a,b,c,d]){
     const q=indices.get(i)
     if(q)for(let k=0;k<3;k++)q.n[k]+=n[k]
    }
   }
   for(const q of points){q.area=Math.sqrt(dot(q.n,q.n));q.n=unit(q.n)}
   const halves=[points.filter(q=>q.side<=0),points.filter(q=>q.side>=0)]
   for(const q of field){
    if(!q.weight)continue
    if(mesh)q.v=target[q.i].map((a,k)=>a/ranges[k])
    const avg=[0,0,0],near=[]
    for(const r of halves[+(q.side>0)]){
     const dx=r.v[0]-q.v[0],dy=r.v[1]-q.v[1],dz=r.v[2]-q.v[2]
     const d2=dx*dx+dy*dy+dz*dz
     if(d2>=1)continue
     near.push(r)
     const w=1-1.45*d2
     if(w<=0)continue
     const a=w*w*w*r.area
     for(let k=0;k<3;k++)avg[k]+=a*r.n[k]
    }
    const n=unit(avg),u=unit(cross(n,Math.abs(n[1])<.9?[0,1,0]:[1,0,0])),v=cross(n,u)
    mat.fill(0)
    for(const r of near){
     const dx=r.v[0]-q.v[0],dy=r.v[1]-q.v[1],dz=r.v[2]-q.v[2]
     const fade=1-dx*dx-dy*dy-dz*dz
     if(fade<=0)continue
     const similarity=dot(n,r.n)
     if(similarity<.04)continue
     const w=fade*fade*fade*r.area*smooth(.04,.62,similarity)
     const d=[dx,dy,dz],x=dot(d,u),y=dot(d,v)
     terms[0]=x*x;terms[1]=y*y;terms[2]=x*y;terms[3]=x;terms[4]=y;terms[6]=dot(n,d)
     for(let i=0;i<6;i++)for(let j=i;j<7;j++)mat[i*7+j]+=w*terms[i]*terms[j]
    }
    // Eliminate the derivative terms in the symmetric normal equations.
    // The constant term is the offset along the local surface normal.
    const sum=mat[40]
    if(sum<1e-8)continue
    for(let i=0;i<6;i++)mat[i*8]+=(i<3?.00028:.00002)*sum
    for(let i=0;i<5;i++){
     for(let j=i+1;j<6;j++){
      const k=mat[i*7+j]/mat[i*8]
      for(let c=j;c<7;c++)mat[j*7+c]-=k*mat[i*7+c]
     }
    }
    const dist=clamp(mat[41]/mat[40],-.087,.087)*q.weight*.99
    for(let k=0;k<3;k++){
     target[q.i][k]+=n[k]*dist*ranges[k]
     if(mesh)mesh.v[q.i][k]=(target[q.i][k]-mesh.offset[k])/mesh.scale
    }
   }
  }
  // Restore the broad lateral and posterior arcs after smoothing. The
  // peak travels along a few centimetres of surface as proportions change.
  // Return the lost span over the same footprint, keeping the crease free.
  if(mesh)return
  const fitted=seatSize(vertices)
  const width=anchor[0]-fitted[0],depth=anchor[1]-fitted[1]
  for(const {i} of points){
   const [x,y,z]=rest[i],q=vertices[i],u=Math.abs(x)
   const side=smooth(.06,.18,u)*smooth(.557,.873,y)*smooth(1.18,.933,y)
   const back=smooth(.012,-.105,z)*smooth(.01,.05,u)*smooth(.65,.912,y)*smooth(1.16,.987,y)
   q[0]+=Math.sign(x)*width*side
   q[2]+=depth*back
  }
 }
 // The upper attachment fades out of the pressure solve. Roll the free
 // flank back into it across the whole outer arc, including its border.
 // Work at constant height so the apex, rib contact and front relief stay put.
 function roundFlank(vertices,rest,patch,volume){
  const gain=smooth(3.56,5.46,volume)
  if(!gain||!patch.support)return
  const {x0,y0,z0,ry,rz}=patch.support
  for(let i=0;i<rest.length;i++){
   const [x,y,z]=rest[i]
   if(Math.abs(x)>.15||y<1.236||y>1.442||z<.023)continue
   const q=vertices[i]
   const u=(Math.abs(q[0])-x0)/x0,v=(q[1]-y0)/ry,w=(q[2]-z0)/rz
   if(u<=.02||v<=0)continue
   const arc=smooth(.02,.92,u)*smooth(-1.09,-.42,w)*smooth(1.06,.58,w)
   const inset=(patch.front?.228:.176)*v*v/(1+.120*v**4)
   q[0]-=Math.sign(x)*gain*arc*x0*inset*smooth(.024,.065,z)*smooth(1.441,1.392,y)
  }
 }
 // The contour handles locate the bounds. Reconstruct the free surface
 // in 3D before subdivision so no individual handle can square off a corner.
 function fairBust(vertices,rest,faces,p){
  const edit=curves.bustEdit(p.contour)
  const gain=smooth(0,.34,edit)*smooth(.28,1.08,p.breast)
  if(!gain)return
  const extent=(ids,k)=>Math.max(...ids.map(i=>Math.abs(vertices[i][k])))
  const outer=extent([1419,1363,1421,1362,1418],0)
  const peak=extent([1423,1425,1353,1361,1349,1365],2)
  const bottom=Math.min(...[1411,1309,1413,1409].map(i=>vertices[i][1]))
  const rx=.482*outer,cx=outer-rx
  const ry=clamp((vertices[1423][1]+vertices[1425][1])*.5-bottom,rx*.985,rx*1.17)
  const rz=clamp((peak-vertices[550][2])*.81,rx*.74,rx*1.15)
  const cy=bottom+ry,cz=peak-rz
  // Profile fitting already moves the upper chest. Limit the residual
  // support and spread it across the upper slope so it cannot build a
  // second pair of ridges alongside the fixed sternum.
  const support=Math.min(ry*.10,p.frame*.006)
  const nodes=new Map()
  for(let i=0;i<rest.length;i++){
   const [sx,y,z]=rest[i],x=Math.abs(sx)
   if(x>=.15||y<=1.25||y>=1.487||z<=.008||sternum[i])continue
   const bridge=smooth(1.345,1.41,y)*smooth(1.487,1.429,y)*smooth(.008,.033,z)
    *smooth(.022,.073,x)*smooth(.139,.087,x)
   if(bridge)vertices[i]=[vertices[i][0],vertices[i][1],vertices[i][2]+gain*support*bridge]
   const w=smooth(.015,.036,x)*smooth(.15,.122,x)*smooth(.036,.074,z)
    *smooth(1.25,1.275,y)*smooth(1.424,1.342,y)
   if(w)nodes.set(i,{i,w,ids:new Set(),base:vertices[i]})
  }
  for(const f of faces)for(let j=0;j<4;j++){
   const node=nodes.get(f[j])
   if(node)node.ids.add(f[(j+1)%4]).add(f[(j+3)%4])
  }
  // Relax along the surface while projecting onto a rounded lower pole
  // and an elongated upper arc. Keep the attachment and sternum fixed.
  for(let pass=0;pass<7;pass++){
   const moved=[]
   for(const {i,w,ids,base} of nodes.values()){
    const q=vertices[i].map((v,k)=>{
     let sum=0
     for(const j of ids)sum+=vertices[j][k]
     return v+(sum/ids.size-v)*.43
    })
    const sign=Math.sign(q[0]),u=(Math.abs(q[0])-cx)/rx,v=(q[1]-cy)/ry,t=(q[2]-cz)/rz
    const up=Math.max(0,v)
    const d=Math.hypot(u*(1+.18*up*up),v/(1+.37*up),t+.49*up*up)
    const delta=clamp(1.021/Math.max(.01,d)-1,-.25,.23)
    const weight=gain*w*smooth(-.96,-.36,t)
    const target=[q[0]+sign*rx*u*delta,q[1]+ry*v*delta,q[2]+rz*t*delta]
    moved.push([i,base.map((a,k)=>a+(target[k]-a)*weight)])
   }
   for(const [i,q] of moved)vertices[i]=q
  }
 }
 function adapt(p,fixed=false,clearance=0){
  const roundSeat=p.glutes>=1.85||p.pelvis>=1.57
  const vertices=deform(p),faces=F.slice(),loops={arm:0,leg:0}
  // Open the rest arms only if unusually wide hips obstruct them. Rotate
  // around the fitted upper-arm ring. Carry every finger with the hand.
  if(clearance){
   const shoulder=[0,1].map(k=>vertices.slice(581,591).reduce((sum,q)=>sum+q[k],0)/10)
   for(let i=0;i<N;i++){
    const [x,y]=V[i],q=vertices[i],s=Math.sign(x)
    const a=clearance*Math.PI/180*(Math.abs(x)>=.23?1:smooth(.132,.223,Math.abs(x))*smooth(1.16,1.32,y))
    if(!a)continue
    const dx=s*q[0]-shoulder[0],dy=q[1]-shoulder[1]
    vertices[i]=[s*(shoulder[0]+dx*Math.cos(a)-dy*Math.sin(a)),shoulder[1]+dx*Math.sin(a)+dy*Math.cos(a),q[2]]
   }
  }
  const seatGoal=seatSize(vertices)
  fairSeat(vertices,p)
  const rest=V.slice()
  const refine=curves.refinement(p.contour)
  const length=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
  for(const {limb,strip} of fixed?[]:strips){
   const arm=limb==='arm'
   const segment=arm?(V[strip[0][1]][0]**2<.32**2?p.upperArm:p.forearm):(V[strip[0][1]][1]>.5?p.thigh:p.shin)
   const scale=p[limb]*segment
   const spacing=strip.reduce((s,[,a,b])=>s+length(vertices[a],vertices[b]),0)/strip.length/p.frame
   const dense=scale>1.07&&spacing>(arm?.048:.1)
   const short=scale<.79&&spacing>(arm?.029:.056)
   // Space the upper leg loops more evenly under a broad seat.
   const thighFill=!arm&&roundSeat&&V[strip[0][1]][1]>.65
   const calfFill=refine.calf&&!arm&&V[strip[0][1]][1]<.5&&spacing>.05
   if(!dense&&!short&&!thighFill&&!calfFill)continue
   const splits=new Map()
   const half=(a,b)=>{
    const id=key(a,b)
    if(!splits.has(id)){
     // Continue each rail through the split with a bounded cubic midpoint.
     function tangent(i,j){
      const q=vertices[i],r=vertices[j],step=length(q,r)
      const delta=r.map((x,k)=>x-q[k])
      if(adj[i].size!==4)return delta
      const prev=[...adj[i]].find(l=>l!==j&&![...adj[l]].some(m=>m!==i&&adj[j].has(m)))
      if(prev==null)return delta
      const u=vertices[prev],gain=step/Math.max(length(q,u),1e-8)
      return delta.map((x,k)=>(x+(q[k]-u[k])*gain)*.5)
     }
     const u=tangent(a,b),v=tangent(b,a)
     const point=vertices[a].map((x,k)=>(x+vertices[b][k])*.5+(u[k]+v[k])*.125)
     rest.push(V[a].map((q,k)=>(q+V[b][k])*.5))
     splits.set(id,vertices.push(point)-1)
    }
    return splits.get(id)
   }
   for(const [i,a,b,c,d] of strip){
    const u=half(a,b),v=half(c,d)
    faces[i]=[a,u,v,d];faces.push([u,b,c,v])
   }
   loops[limb]++
  }
  const patch={mid:new Map(),center:new Map(),tiles:new Map(),added:{breast:0,glutes:0}}
  if(!fixed){
   // Support both high volume and tight turns from local contour edits.
   patch.front=p.breast>3.5||refine.bust
   if(patch.front){
    const previous=faces.length
    refineVolume(frontPatch,vertices,faces,rest,patch,p.breast)
    patch.added.breast=faces.length-previous
   }
   if(roundSeat){
    const previous=faces.length
    refineVolume(rearPatch,vertices,faces,rest,patch,p.glutes)
    patch.added.glutes=faces.length-previous
   }
  }
  if(fixed&&p.glutes>1.48)settleSeat(vertices,rest,rearIds.map(i=>[i,[...adj[i]]]),patch,p.glutes,false)
  if(fixed&&p.breast>3.64){
   const x0=.5*vertices[1419][0],y0=.5*(vertices[1423][1]+vertices[1425][1])
   const peak=.5*(vertices[1423][2]+vertices[1425][2])
   const ry=Math.max(y0-vertices[1411][1],x0*.84)
   const rz=Math.max((peak-vertices[550][2])*.456,x0*.59)
   roundReturn(vertices,patch,p.breast,padIds.map(i=>[i,[...adj[i]]]),x0,y0,peak-rz,ry,rz)
  }
  roundFlank(vertices,rest,patch,p.breast)
  polishSeat(vertices,rest,faces,p,seatGoal)
  if(p.contour)curves.warp(vertices,rest,p.contour,p.frame)
  fairBust(vertices,rest,faces,p)
  const extra=vertices.length-N,index=i=>i<N?i:i+extra
  fairCorners(vertices,faces,sternum)
  return {vertices:vertices.concat(base.vertices.slice(N)),faces:faces.concat(base.faces.slice(F.length).map(f=>f.map(index))),
   bodyIndex:base.bodyIndex.map(index),loops,rest,clearance,patch}
 }
 // Apply a common radial displacement to the welded collar. Follow
 // mesh edges so a nearby chin or an ear never gets pulled into the neck.
 function collar(head,mesh,width){
  const {v,f,positions,headIndex,neck}=mesh
  const scale=head.level?2:1,limit=6*scale
  const links=Array.from({length:v.length},()=>[])
  for(const face of f)face.forEach((i,j)=>links[i].push(face[(j+1)%4]))
  const stop=new Set(mesh.paths.filter(([k])=>k==='jaw').flatMap(([,ids])=>ids))
  const dist=new Map(neck.map(i=>[i,0]))
  for(const [i,d] of dist)if(d<limit)for(const j of links[i]){
   if(!dist.has(j)&&!stop.has(j))dist.set(j,d+1)
  }
  const pivot=neck.reduce((s,i)=>s+positions[i][2],0)/neck.length
  const q=v.slice()
  let weight=new Map()
  for(const [i,d] of dist){
   const [x,,z]=positions[i],r=Math.hypot(x,z-pivot)
   weight.set(i,smooth(limit/scale,.75,d/scale)*smooth(.082,.036,r))
  }
  for(let pass=0;pass<3*scale;pass++){
   const next=new Map()
   for(const [i,w] of weight){
    const mean=links[i].reduce((s,j)=>s+(weight.get(j)||0),0)/links[i].length
    next.set(i,dist.get(i)===0?1:.52*w+.48*mean)
   }
   weight=next
  }
  for(const [i,w] of weight){
   const [x,,z]=positions[i],s=(width-1)*w/head.scale
   q[i]=[v[i][0]+s*x,v[i][1],v[i][2]+s*(z-pivot)*(width>1?.45:.78)]
  }
  if(!head.level)fairCorners(q,mesh.f.filter((_,i)=>['neck','under','nape'].includes(mesh.regions[i])))
  const hv=headIndex.map(i=>q[i])
  return [{...head,v:hv,positions:hv.map(head.world),neckNormals:null,skin:null},
   {...mesh,v:q,positions:q.map(head.world),neckNormals:null,skin:null}]
 }
 // Scale about the base of the skull. Use edge distance on the head only,
 // so larger heads never drag a shoulder up or stretch the face components.
 function resizeHead(head,mesh,size){
  if(size===1)return [head,mesh]
  const links=head.v.map(()=>[])
  for(const f of head.f)for(let j=0;j<4;j++){
   const a=f[j],b=f[(j+1)%4]
   links[a].push(b);links[b].push(a)
  }
  const reach=head.level?10:5
  const steps=new Map(head.neck.map(i=>[i,0]))
  for(const [i,d] of steps)if(d<reach)for(const j of links[i])if(!steps.has(j))steps.set(j,d+1)
  const pivot=[0,1.541,-.024]
  const scale=head.scale*size,offset=head.offset.map((v,k)=>pivot[k]+size*(v-pivot[k]))
  const world=q=>q.map((v,k)=>offset[k]+scale*v)
  const positions=mesh.positions.slice()
  head.positions.forEach((q,i)=>{
   const d=steps.get(i)??reach
   if(!d)return
   const w=smooth(0,reach,d)*(size-1)
   positions[mesh.headIndex[i]]=q.map((v,k)=>v+w*(v-pivot[k]))
  })
  // The oblique fan under the jaw shrinks with the skull on one
  // side and stays at collar size on the other. Resolve shallow
  // reflex corners here so they cannot rescale an unrelated limb.
  if(size<1){
   const under=mesh.f.filter((_,i)=>mesh.regions[i]==='under')
   for(let pass=0;pass<2;pass++)fairCorners(positions,under)
  }
  const v=positions.map(q=>q.map((x,k)=>(x-offset[k])/scale))
  const local={world,offset,scale,neckNormals:null,skin:null}
  return [{...head,...local,v:mesh.headIndex.map(i=>v[i]),positions:mesh.headIndex.map(i=>positions[i])},
   {...mesh,...local,v,positions}]
 }
 // Shift the fitted head with the upper neck only after welding. Preserve
 // local coordinates for eye, lash and mouth geometry on the same head.
 function carryHead(pair,p){
  const dz=curves.headDepth(p.contour)*p.frame
  if(!dz)return pair
  const [head,mesh]=pair,{rest}=correspondence(mesh)
  const headIds=new Set(mesh.headIndex)
  const offset=head.offset.slice(),scale=head.scale
  offset[2]+=dz
  const world=q=>q.map((v,k)=>offset[k]+scale*v)
  const positions=mesh.positions.map(([x,y,z],i)=>{
   const r=rest[i],w=headIds.has(i)?1:r?smooth(1.454,1.511,r[1])*smooth(.113,.061,Math.abs(r[0])):0
   return [x,y,z+w*dz]
  })
  const v=positions.map(q=>q.map((x,k)=>(x-offset[k])/scale))
  const local={world,offset,neckNormals:null,skin:null}
  return [{...head,...local,v:mesh.headIndex.map(i=>v[i]),positions:mesh.headIndex.map(i=>positions[i])},
   {...mesh,...local,v,positions}]
 }
 function dimensions(mesh){
  const crown=Math.max(...mesh.positions.map(q=>q[1]))
  const sole=Math.min(...mesh.positions.map(q=>q[1]))
  const chin=Math.min(...mesh.paths.filter(([k])=>k==='jaw').flatMap(([,line])=>line.map(i=>mesh.positions[i][1])))
  return {heightCm:100*(crown-sole),headsTall:(crown-sole)/(crown-chin),crown,chin,sole}
 }
 // Detect reflex corners and crossings on the cheap control cage. A
 // sweep over X narrows the candidate pairs before segment/triangle tests.
 function unsafe(cage,report,contact){
  const v=cage.positions
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  function hit(a,b,c,d,e){
   const ray=sub(b,a),u=sub(d,c),w=sub(e,c),h=cross(ray,w),det=dot(u,h)
   if(Math.abs(det)<1e-15)return false
   const t=sub(a,c),x=dot(t,h)/det
   if(x<0||x>1)return false
   const q=cross(t,u),y=dot(ray,q)/det
   if(y<0||x+y>1)return false
   const z=dot(w,q)/det
   return z>0&&z<1
  }
  function pierce(a,b){
   for(let j=0;j<6;j++){
    const p=a[j%4],q=a[j<4?(j+1)%4:j-2]
    if(hit(p,q,b[0],b[1],b[2])||hit(p,q,b[0],b[2],b[3])||hit(p,q,b[1],b[2],b[3])||hit(p,q,b[1],b[3],b[0]))return true
   }
   return false
  }
  const boxes=[],normals=new Map()
  let failed=false
  function issue(type,ids,other){
   if(type==='crossing'&&cage.softContact?.(ids,other,cage.posed?v:null)){
    if(contact)contact({type,ids,other,tissue:true})
    return false
   }
   const joint=cage.posed&&cage.foldContact?.(type,ids,other)
   if(joint){
    if(contact)contact({type,ids,other,joint})
    return false
   }
   failed=true
   if(report)report({type,ids,other})
   return !report
  }
  // Connected cages list body quads first. Include elevated hands against
  // the rigid facial surface, without treating nested mouth walls as limbs.
  let bodyTop=-Infinity
  for(let i=0;i<cage.f.length;i++){
   const tag=cage.regions[i]
   const facial=tag!=='body'&&tag!=='neck'&&tag!=='under'&&tag!=='nape'
   if(facial&&(!cage.posed||cage.f[i].every(id=>v[id][1]>bodyTop)))continue
   const ids=cage.f[i],q=ids.map(j=>v[j])
   const n=cross(sub(q[2],q[0]),sub(q[3],q[1]))
   if(!facial)for(let j=0;j<4;j++){
    if(dot(n,cross(sub(q[(j+1)%4],q[j]),sub(q[(j+3)%4],q[j])))<=0&&issue('corner',ids))return true
    // Opposite-facing neighbours can fold during subdivision even if
    // the coarse polygons do not yet intersect.
    const a=ids[j],b=ids[(j+1)%4],key=Math.min(a,b)*v.length+Math.max(a,b)
    const prev=normals.get(key)
    if(prev&&dot(prev.n,n)<-.7*Math.sqrt(dot(prev.n,prev.n)*dot(n,n))&&issue('fold',ids,prev.ids))return true
    normals.set(key,{n,ids})
   }
   const lo=[...q[0]],hi=[...q[0]]
   for(let j=1;j<4;j++)for(let k=0;k<3;k++){
    lo[k]=Math.min(lo[k],q[j][k]);hi[k]=Math.max(hi[k],q[j][k])
   }
   if(tag==='body')bodyTop=Math.max(bodyTop,hi[1])
   boxes.push({ids,q,lo,hi,facial,tag})
  }
  boxes.sort((a,b)=>a.lo[0]-b.lo[0])
  for(let i=0;i<boxes.length;i++){
   const a=boxes[i]
   for(let j=i+1;j<boxes.length&&boxes[j].lo[0]<=a.hi[0];j++){
    const b=boxes[j]
    if(a.facial&&b.tag!=='body'||b.facial&&a.tag!=='body')continue
    if(b.lo[1]>a.hi[1]||a.lo[1]>b.hi[1]||b.lo[2]>a.hi[2]||a.lo[2]>b.hi[2])continue
    if(a.ids.some(id=>b.ids.includes(id)))continue
    if((pierce(a.q,b.q)||pierce(b.q,a.q))&&issue('crossing',a.ids,b.ids))return true
   }
  }
  return failed
 }
 const neutral=adapt(defaults)
 function prepare(low,p){
  if(!p.contour&&!fields.some(([k])=>k!=='heightCm'&&p[k]!==defaults[k]))return neutral
  const requested={...p}
  // First try the exact request. For extreme combinations, back off
  // to a valid cage without discarding the requested proportions or height.
  const span=Math.max(...fields.filter(([k])=>k!=='heightCm').map(([k])=>Math.abs(requested[k]-1)))
  const valid=angle=>{
   const binding=adapt(p,low.info.topology==='fixed',angle)
   const full=solver.connect(low,binding)
   full.binding=binding
   closeFold(full,p)
   const pair=p.neckWidth===1?[low,full]:collar(low,full,p.neckWidth)
   const cage=carryHead(resizeHead(...pair,p.headSize),p)[1]
   if(cage.positions.every(q=>q.every(Number.isFinite))&&!unsafe(cage))return binding
  }
  for(let step=0;step<=20;step++){
   const binding=valid(0)
   if(binding)return binding
   if(step<3&&p.pelvis>1.55){
    for(const lift of [4,9,16,24,32]){
     const opened=valid(lift)
     if(opened)return opened
    }
   }
   // Reduce the deviation only on actual contact. Keep requested height.
   const t=step<10?.88**(step+1):Math.min(.88**10,8/span)*.5**(step-9)
   for(const k of Object.keys(defaults))if(k!=='heightCm')p[k]=1+t*(requested[k]-1)
   if(p.contour)p.contour=requested.contour.map(x=>t*x)
  }
  delete p.contour
  for(const k in defaults)if(k!=='heightCm')p[k]=defaults[k]
  return neutral
 }
 // Fit a single straight line through the welded seam. Measure every
 // subdivision midpoint as well as the cage vertices in final coordinates.
 function neckColumn(head,mesh,taper){
  if(!taper)return head
  const {rest,indices}=correspondence(mesh),{positions,v}=mesh
  const rail=[1258,1265,1272,1271,1352].map(id=>indices[id])
  const [top,y0]=positions[rail[0]],depth=y0-positions[rail.at(-1)][1]
  if(!(depth>0&&top>0))return head
  const slope=top*clamp((taper-.62)/3,0,.13)/depth
  const adjust=i=>{
   const [x,y]=positions[i]
   return clamp((top+slope*(y-y0))/Math.abs(x)-1,-.36,.16)
  }
  const shift=(i,f,dy=0)=>{
   const q=positions[i],r=v[i],dx=q[0]*f
   positions[i]=[q[0]+dx,q[1]+dy,q[2]]
   v[i]=[r[0]+dx/mesh.scale,r[1]+dy/mesh.scale,r[2]]
  }
  const seam=new Set(mesh.neck),links=new Map(),edges=new Map(rail.map(i=>[i,new Set()]))
  mesh.f.forEach((face,j)=>{
   const neck=mesh.regions[j]==='neck'
   if(!neck&&(!head.level||!face.some(i=>edges.has(i))))return
   face.forEach((i,k)=>{
    const b=face[(k+1)%face.length]
    edges.get(i)?.add(b);edges.get(b)?.add(i)
    if(neck){
     if(!links.has(i))links.set(i,new Set())
     if(!links.has(b))links.set(b,new Set())
     links.get(i).add(b);links.get(b).add(i)
    }
   })
  })
  // Continue up the neck rings on the head side. Keep the shared ring
  // fixed and release the correction as the neck reaches the jaw.
  const seen=new Set(seam)
  let ring=[...seam]
  const levels=head.level?6:3
  for(let step=1;step<levels;step++){
   const next=[]
   for(const i of ring)for(const k of links.get(i)??[]){
    if(seen.has(k))continue
    seen.add(k);next.push(k)
   }
   if(!next.length)break
   const side=next.reduce((a,b)=>positions[a][0]>positions[b][0]?a:b)
   const f=adjust(side)*smooth(1,.67,step/levels)
   for(const k of next)shift(k,f)
   ring=next
  }
  const c=V[1272][1],d=V[1271][1],e=V[1352][1]
  const blend=new Map()
  if(head.level)for(let j=1;j<rail.length;j++){
   const a=rail[j-1],b=rail[j]
   const mid=[...edges.get(a)].find(k=>edges.get(b).has(k))
   if(mid!==undefined)blend.set(a,mid)
  }
  const samples=rail.flatMap(i=>blend.has(i)?[i,blend.get(i)]:[i])
  const knots=samples.map(i=>[rest[i][1],adjust(i)])
  function correction(y){
   for(let j=1;j<knots.length;j++){
    const [a,f]=knots[j-1],[b,g]=knots[j]
    if(y>=b)return f+(g-f)*clamp((a-y)/(a-b),0,1)
   }
   return knots.at(-1)[1]*smooth(1.45,e,y)
  }
  rest.forEach((p,i)=>{
   if(!p||p[1]>=knots[0][0]||p[1]<1.45||seam.has(i))return
   const x=Math.abs(p[0]),y=p[1]
   // Below the turn, only the anterior strip runs to the clavicle.
   // Keep the trapezius free to flare laterally behind it.
   const front=smooth(-.029,-.017,p[2])
   const weight=1-smooth(c,d,y)*(1-front)
   const scale=correction(y)*smooth(.078,.040,x)*weight
   // The trapezius overlaps the lower neck behind the straight throat.
   // Start its sweep on the ring above the old corner. Evaluate the
   // same smooth field at the extra subdivision samples on both sides.
   const side=smooth(.013,.032,x)*(1-front)
   const rise=smooth(V[1258][1],c-.012,y)**1.55
   const sweep=side*rise*smooth(.065,.037,x)*smooth(1.479,c,y)
   const lift=side*smooth(V[1258][1],c,y)*smooth(1.463,1.498,y)*smooth(.113,.043,x)
   if(scale||sweep||lift)shift(i,scale+.48*sweep,.14*top*lift)
  })
  return {...head,v:mesh.headIndex.map(i=>v[i]),positions:mesh.headIndex.map(i=>positions[i])}
 }
 function fit(low,params,stage='final'){
  // Trial bindings and subdivision must not replace the cached body of a previous fit.
  low={...low}
  const p=normalize(params)
  const active=!!p.contour||fields.some(([k])=>p[k]!==defaults[k])
  const requested={...p},binding=prepare(low,p)
  let head=stage==='low'?low:solver.refit(solver.subdivide(low,binding))
  let mesh=solver.connect(head,binding)
  mesh.binding=binding
  const anchors=pelvicAnchors(p)
  if(!active){mesh.anchors=anchors;solver.bindBody(head,mesh);return head}
  if(mesh.head.level){
   closeFold(mesh,p)
   polishSeat(binding.vertices,binding.rest,binding.faces,p,null,mesh)
  }
  if(p.neckWidth!==1)[head,mesh]=collar(head,mesh,p.neckWidth)
  if(p.headSize!==1)[head,mesh]=resizeHead(head,mesh,p.headSize)
  if(curves.headDepth(p.contour))[head,mesh]=carryHead([head,mesh],p)
  head=neckColumn(head,mesh,p.contour?.[37])
  const top=Math.max(...mesh.positions.map(q=>q[1])),bottom=Math.min(...mesh.positions.map(q=>q[1]))
  const ratio=p.heightCm?p.heightCm*.01/(top-bottom):1
  const place=([x,y,z])=>[x*ratio,(y-bottom)*ratio,z*ratio]
  const transform={world:q=>place(head.world(q)),offset:place(head.offset),scale:head.scale*ratio}
  const out={...head,...transform,positions:head.positions.map(place),bodyParams:p,adjusted:!!requested.contour?.some((v,i)=>v!==p.contour?.[i])||fields.some(([k])=>p[k]!==requested[k]),loops:binding.loops,restArmLift:binding.clearance}
  const full={...mesh,...transform,positions:mesh.positions.map(place),head:out,loops:binding.loops,anchors:anchors.map(place)}
  if(mesh.softContact){
   full.softContact=(a,b,posed)=>mesh.softContact(a,b,posed,ratio)
   const {nearest,touch,slip,tolerance}=mesh.seating
   full.seating={nearest:nearest*ratio,touch,slip:slip*ratio,tolerance:tolerance*ratio}
  }
  solver.bindBody(out,full)
  return out
 }
 // Shell diagnostics describe the solver. Signed distances and tangential
 // travel are measurements on the returned mesh in its final metre scale.
 function volumeReport(mesh){
  const {frontVolume,rearVolume}=mesh.binding?.patch||{}
  const report={}
  if(frontVolume)report.breast=frontVolume
  if(rearVolume)report.glutes=rearVolume
  if(mesh.seating){
   const {nearest,touch,slip,tolerance}=mesh.seating
   report.contact={nearestMM:Number.isFinite(nearest)?nearest*1000:null,embeddedSamples:touch,
    maxSlideMM:slip*1000,allowanceMM:tolerance*1000}
  }
  return report
 }
 // Fit the pelvic pivots on the underlying frame. Growing only the soft
 // layer should not translate the hip centres, sacrum or spine.
 const pivotIds=[0,1,2,3,4,5,6,7,499,522,1373,1382,1447,1462]
 const pelvicAnchors=p=>deform({...p,glutes:1},pivotIds)
 const sample=(body,indices)=>deform(normalize(body),indices)
 return {fit,normalize,fields,defaults,groups,examples,styles,dimensions,unsafe,sample,pelvicAnchors,volumeReport,volumeResponse,outerSpan}
}
if(typeof module!=='undefined')module.exports=BodyFit
