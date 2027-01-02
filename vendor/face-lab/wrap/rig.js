// A standing pose is evaluated from a newly bound rest mesh, never a posed one.
// +Y up, +Z forward, positive X on the character's left. Rotations are degrees.
function StandingRig(){
 // A support pivots with the same centre as the main joint, partway
 // through its arc. It is a sibling so the distal chain keeps its full
 // rotation. The last value specifies how much shared weight to carry.
 const supports=[['UpperArm','ArmSupport',.5,0],['LowerArm','ElbowSupport',.5,.75],
  ['UpperLeg','HipSupport',.5,.92],
  ['LowerLeg','KneeSupport',.5,.62],['Foot','FootSupport',.4,.6]]
 const sideNames=['left','right']
 // First ring, number of vertices, vertices per ring and hinge locations.
 // Entries address the original cage before the limb strips are inserted.
 const fingers=[['Thumb',876,87,8,3,6],['Index',963,71,8,2,5],
  ['Middle',1034,71,8,2,5],['Ring',1105,71,8,2,5],['Little',1176,71,8,2,5]]
 const toes=[['BigToe',128,39,8,2],['SecondToe',167,28,6,2],['ThirdToe',195,28,6,2],
  ['FourthToe',223,28,6,2],['LittleToe',251,28,6,2]]
 for(const [key,,,,,end] of [...fingers,toes[0]])for(const seg of end?['Base','Mid','Tip']:['Base','Tip']){
  const bone=key+seg
  supports.push([bone,bone+'Support',.5,.66])
 }
 const lower=name=>name[0].toLowerCase()+name.slice(1)
 const trunk=[
  ['pelvisTilt','Pelvic tilt',-20,20],['pelvisYaw','Pelvic turn',-35,35],['pelvisRoll','Hip slope',-15,15],
  ['lean','Lean forward',-24,24],['turn','Torso turn',-35,35],['bend','Side bend',-20,20],
  ['headPitch','Head pitch',-25,25],['headYaw','Head turn',-50,50],['headRoll','Head tilt',-24,24]
 ]
 const limb=[
  ['clavicle','Shoulder lift',-12,16],['armRaise','Arm lift',-52,90],['armForward','Forward swing',-30,55],
  ['armTwist','Upper arm twist',-50,50],['elbow','Elbow flexion',-8,145],['elbowSide','Elbow plane bend',-80,80],['forearmTwist','Forearm twist',-70,70],
  ['wrist','Wrist flexion',-70,75],['wristRoll','Radial deviation',-35,25],['hipSpread','Leg spread',-9,32],
  ['hipForward','Hip flexion',-30,95],['hipTwist','Hip rotation',-30,30],['knee','Knee flexion',-6,145],
  ['ankle','Ankle pitch',-32,50],['footRoll','Foot inversion',-20,30],['footTurn','Foot turn',-35,35],['footLevel','Sole leveling',-20,20],
  ['spread','Finger spread',-7,16],['thumbOpposition','Thumb opposition',-15,40],
  ...fingers.map(([k])=>[lower(k)+'Curl',k+' curl',-8,95]),
  ['toeLift','Toe lift',-24,38],['toeCurl','Toe curl',-8,25],['bigToeLift','Big toe lift',-15,32]
 ]
 const fine=fingers.flatMap(([k])=>['Base','Mid','Tip'].map(t=>[lower(k)+t,k+' '+t.toLowerCase(),-15,90]))
 const angles=limb.concat(fine)
 // A and T provide starting angles for the standing fit.
 // Manual pose previews share the same neutral bind cage.
 const poses={A:{armRaise:-16},Relaxed:{armRaise:-30,elbow:7,hipSpread:3},T:{armRaise:40},Wide:{armRaise:-15,hipSpread:13,knee:5}}
 function normalize(input={},side=false){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid standing pose')
  const values={}
  for(const [key,value] of Object.entries(input)){
   if(!side&&sideNames.includes(key)){values[key]=normalize(value,true);continue}
   if(!Number.isFinite(value)||Math.abs(value)>180||!(side?angles:trunk.concat(angles)).some(([k])=>k===key))throw Error('Invalid joint angle')
   values[key]=value
  }
  return values
 }
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i])
 const mul=(a,t)=>a.map(x=>x*t)
 const mean=ps=>mul(ps.reduce(add,[0,0,0]),1/ps.length)
 const unit=v=>mul(v,1/Math.max(1e-12,Math.hypot(...v)))
 const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
 const blend=(a,b,t)=>add(mul(a,1-t),mul(b,t))
 function smooth(a,b,v){
  const t=Math.min(1,Math.max(0,(v-a)/(b-a)))
  return t*t*(3-2*t)
 }
 // Quaternions use glTF order. All joint bind rotations are identity.
 const I=[0,0,0,1],X=[1,0,0],Y=[0,1,0],Z=[0,0,1]
 function rot(axis,angle){
  const a=(angle||0)*Math.PI/360
  return [...mul(axis,Math.sin(a)),Math.cos(a)]
 }
 function product([x,y,z,w],[a,b,c,d]){
  return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
 }
 function rotate(q,v){
  const t=mul(cross(q,v),2)
  return add(add(v,mul(t,q[3])),cross(q,t))
 }
 const euler=(x,y,z)=>product(rot(Z,z),product(rot(Y,y),rot(X,x)))
 // Recover correspondence from subdivision stencils. The final vertex order
 // starts with the head. Added strips carry interpolated rest coordinates.
 function correspondence(mesh){
  const {rest,faces}=mesh.binding,indices=rest.map((_,i)=>i)
  if(!mesh.head.level)return {rest,indices}
  const points=Array(mesh.v.length)
  for(let f=0;f<faces.length&&mesh.regions[f*4]==='body';f++){
   const parent=faces[f],corners=parent.map(i=>rest[i])
   for(let k=0;k<4;k++){
    const [a,b,c]=mesh.f[f*4+k]
    indices[parent[k]]=a
    points[a]=corners[k]
    points[b]=blend(corners[k],corners[(k+1)%4],.5)
    if(!k)points[c]=mean(corners)
   }
  }
  return {rest:points,indices}
 }
 function skeleton(at,neck){
  const ring=(start,n=8)=>mean(Array.from({length:n},(_,i)=>at(start+i)))
  const center=q=>[0,q[1],q[2]]
  const reflect=([x,y,z],s)=>[s*x,y,z]
  const pelvis=center(mean([at(1373),at(499)]))
  // Place spinal axes behind the abdominal wall. None of these anchors
  // depend on the moving outer bust or the width of a sleeve.
  const spine=center(blend(at(522),at(1382),.32))
  const chest=center(blend(at(1325),at(1304),.38))
  const collar=center(blend(at(1313),at(1286),.475))
  // Work in the fitted segment frames. The skin centroid can move away
  // from the bony hinge as the user changes soft tissue and limb length.
  // Fractions below are artistic priors for this cage, not human constants.
  function section(c,start,count,normal,fraction){
   let lo=Infinity,hi=-Infinity
   for(let i=0;i<count;i++){
    const d=dot(sub(at(start+i),c),normal)
    lo=Math.min(lo,d);hi=Math.max(hi,d)
   }
   return add(c,mul(normal,lo+fraction*(hi-lo)))
  }
  const front=unit(sub(at(633),at(629)))
  const elbow=section(ring(626),626,8,front,.465)
  const dorsal=unit(sub(at(683),at(687)))
  // Two rows of carpal bones contribute to wrist motion. Locate
  // the proximal hinge on the forearm side of the narrow section,
  // and the midcarpal hinge toward the base of the hand.
  const waist=section(ring(682),682,8,dorsal,.532)
  const run=sub(ring(690),ring(682))
  const carpal=add(waist,mul(run,-.52)),wrist=add(waist,mul(run,.78))
  const knee=ring(40)
  // Anterior and posterior poles of the bent knee loop. This is a
  // stylized neutral-axis approximation, scaled by local knee depth.
  knee[2]=at(46)[2]+.59*(at(42)[2]-at(46)[2])
  // The distal tibia and fibula flank the talus. Locate the pivot
  // forward of both malleoli, below their midpoint, over the heel.
  const medial=at(403),lateral=at(407)
  const ankle=blend(medial,lateral,.442)
  ankle[1]=.47*ankle[1]+.53*mean([at(411),at(415)])[1]
  ankle[2]+=.05*(at(158)[2]-at(431)[2])
  // Inversion follows a second oblique axis from the posterolateral
  // heel toward the medial side of the talus, below the ankle.
  const rear=blend(at(426),at(427),.64)
  const hindfoot=blend(rear,at(404),.29)
  // Centre the glenohumeral pivot over the fitted axillary fold. The
  // outside of the deltoid and its thickness move independently of it.
  const fold=at(578),cap=at(573)
  const shoulder=[fold[0],.5*(fold[1]+cap[1]),ring(581,10)[2]]
  const clavicle=blend(collar,shoulder,.15)
  clavicle[1]=.43*collar[1]+.57*shoulder[1]
  const hip=ring(0)
  hip[1]+=.70*(pelvis[1]-hip[1])
  hip[2]=.4*at(1462)[2]+.6*at(1447)[2]
  const axes={
   elbow:unit(sub(at(631),at(627))),knee:unit(sub(at(44),at(40))),
   ankle:unit(blend(X,unit(sub(lateral,medial)),.58)),hindfoot:unit(sub(at(404),rear)),dorsal
  }
  const joints=[],ids={}
  function joint(name,parent,position){
   ids[name]=joints.length
   joints.push({name,parent:parent?ids[parent]:-1,position})
  }
  joint('Hips',null,pelvis)
  joint('Spine','Hips',spine)
  joint('Chest','Spine',chest)
  joint('Neck','Chest',collar)
  joint('Head','Neck',neck)
  for(const s of [1,-1]){
   const prefix=s===1?'Left':'Right'
   const bone=(name,parent,pos)=>joint(prefix+name,parent,reflect(pos,s))
   bone('Shoulder','Chest',clavicle)
   bone('UpperArm',prefix+'Shoulder',shoulder)
   bone('LowerArm',prefix+'UpperArm',elbow)
   bone('Carpus',prefix+'LowerArm',carpal)
   bone('Hand',prefix+'Carpus',wrist)
   bone('UpperLeg','Hips',hip)
   bone('LowerLeg',prefix+'UpperLeg',knee)
   bone('Foot',prefix+'LowerLeg',ankle)
   bone('Hindfoot',prefix+'Foot',hindfoot)
   // The fast fit samples only the trunk and limb pivots. The complete
   // binding also evaluates knuckles and the metatarsal arcs.
   if(at(963))for(const [name,start,,n,mid,end] of fingers){
    // The palm and flexor pads lie on the closing side of each
    // phalanx. Locate its axis toward the dorsal surface, keeping
    // the thumb in its own, oblique plane.
    const direction=unit(sub(ring(start+n*mid,n),ring(start,n)))
    const across=unit(sub(dorsal,mul(direction,dot(dorsal,direction))))
    const hinge=(j,t)=>section(ring(start+n*j,n),start+n*j,n,across,t)
    const thumb=name==='Thumb'
    const root=hinge(0,thumb?.525:.596),second=hinge(mid,.533),tip=hinge(end,.514)
    const base=blend(root,second,thumb?-.38:-.55)
    bone(name+'Base',prefix+'Hand',base)
    bone(name+'Mid',prefix+name+'Base',second)
    bone(name+'Tip',prefix+name+'Mid',tip)
   }
   if(at(128))for(const [i,[name,start,,n,mid]] of toes.entries()){
    const root=section(ring(start,n),start,n,Y,.546),tip=section(ring(start+n*mid,n),start+n*mid,n,Y,.532)
    // The metatarsal heads follow an arc above the plantar pads.
    // Use the full ball of the foot to set height, not the toe slope.
    const base=blend(root,tip,-.88),column=[1,4,6,8,9][i]
    base[1]=blend(at(340+column),at(327+column),.56)[1]
    bone(name+'Base',prefix+'Hindfoot',base)
    bone(name+'Tip',prefix+name+'Base',tip)
   }
  }
  if(at(963))for(const p of ['Left','Right']){
   for(const [driven,helper] of [...supports,
    ['UpperArm','ArmSwing'],['UpperArm','ArmRoll'],['LowerArm','ElbowSwing'],['LowerArm','ForearmRoll']]){
    const {parent,position}=joints[ids[p+driven]]
    joint(p+helper,joints[parent].name,position)
   }
  }
  return {joints,ids,axes}
 }
 function bind(mesh){
  if(!mesh.head||!mesh.binding)throw Error('Bind the connected body first')
  const {rest,indices}=correspondence(mesh)
  const points=mesh.positions
  const {joints,ids,axes}=skeleton(i=>mesh.anchors?.[i]??points[indices[i]],mean(mesh.neck.map(i=>points[i])))
  // Broaden the blend in proportion to joint depth on short, thick
  // limbs. A near-linear middle avoids reversing a row on compression.
  function thickness(a,b,key,proximal,distal=proximal){
   const pivot=joints[ids['Left'+key]].position
   const span=k=>Math.hypot(...sub(pivot,joints[ids['Left'+k]].position))
   const depth=Math.hypot(...sub(points[indices[a]],points[indices[b]]))
   return smooth(key==='UpperLeg'?.5:.27,key==='UpperLeg'?.95:.53,depth/Math.max(1e-5,Math.min(span(proximal),span(distal))))
  }
  const elbow=thickness(633,629,'LowerArm','UpperArm','Carpus')
  const knee=thickness(42,46,'LowerLeg','UpperLeg','Foot')
  const hip=thickness(2,6,'UpperLeg','LowerLeg')
  function bendWeight(d,span,factor){
   const t=Math.min(1,Math.max(0,.5+.5*d/span))
   return t+(1-.92*factor)*(t*t*(3-2*t)-t)
  }
  // Weights are evaluated in the original parametric domain. Never use a
  // world height cutoff on a posed limb or hand.
  function influences(v){
   if(!v)return [[ids.Head,1]]
   const [sx,y,z]=v,x=Math.abs(sx),prefix=sx>=0?'Left':'Right'
   const q=[]
   // The clavicle receives weight from both the arm and upper torso.
   // Merge before truncation. Importers can overwrite duplicate joint IDs.
   const put=(k,w)=>{
    if(w<=1e-8)return
    const id=ids[k],existing=q.find(a=>a[0]===id)
    if(existing)existing[1]+=w
    else q.push([id,w])
   }
   const local=(k,w)=>put(prefix+k,w)
   const arm=x>=.23?1:smooth(.128,.223,x)*smooth(1.16,1.32,y)
   // The medial crease needs a pelvic anchor only near the groin. Carry
   // the entire thigh ring with the leg below it, including its inner edge.
   const medial=smooth(.001,.035+.003*hip,x)
   const groin=smooth(.017,.087,z)
   const start=1.012-.024*groin,stop=.775-(.04+.045*hip)*groin
   const lift=bendWeight((start+stop)*.5-y,(start-stop)*.5,.82*hip)
   const leg=(1-arm)*lift*(medial+(1-medial)*smooth(.854+.03*groin,.719,y))
   const torso=1-arm-leg
   if(arm>0){
    const u=(x-.147)*.748+(1.421-y)*.664
    const upper=smooth(-.03,.104,u)
    const lower=bendWeight(u-.2445,.0795+.045*elbow,elbow)
    const carpus=smooth(.402,.453,u),hand=smooth(.437,.49,u)
    local('Shoulder',arm*(1-upper))
    local('UpperArm',arm*(upper-lower))
    local('LowerArm',arm*(lower-carpus))
    local('Carpus',arm*(carpus-hand))
    local('Hand',arm*hand)
   }
   if(leg>0){
    const span=.098+.041*smooth(-.008,-.044,z)
    const lower=bendWeight(.503-y,span+knee*(.22-span),knee)
    // The sides of the ankle stay with the shank at the malleoli.
    // The pad under the heel follows the sole even in plantarflexion.
    const sides=smooth(.008,.028,Math.abs(x-.109))*smooth(.046,.012,Math.abs(z+.003))
    const heel=smooth(.036,.074,y)*smooth(.122,.081,y)
    const foot=smooth(.135,.036,y-.158*Math.max(z,0)+.014*sides*heel)
    local('UpperLeg',leg*(1-lower))
    local('LowerLeg',leg*(lower-foot))
    local('Foot',leg*foot)
   }
   if(torso>0){
    const back=smooth(.97,1.18,y),upper=smooth(1.13,1.325,y)
    const clav=smooth(.035,.155,x)*smooth(1.30,1.456,y)
    const top=smooth(1.43,1.509,y)*(1-clav)
    const head=smooth(1.467,1.524,y)*top
    put('Hips',torso*(1-back))
    put('Spine',torso*(back-upper))
    put('Chest',torso*upper*(1-top-clav))
    local('Shoulder',torso*upper*clav)
    put('Neck',torso*(top-head))
    put('Head',torso*head)
   }
   q.sort((a,b)=>b[1]-a[1])
   q.length=Math.min(q.length,4)
   const sum=q.reduce((n,p)=>n+p[1],0)
   if(!(sum>0))throw Error('Missing skin influence')
   return q.map(([i,w])=>[i,w/sum])
  }
  const weights=points.map((_,i)=>influences(rest[i]))
  // Use topology instead of nearest bones, especially between adjacent
  // fingers. Ring numbers are unchanged across all body measurements.
  const stencil=new Set()
  for(const [prefix,handOffset,footOffset] of [['Left',0,0],['Right',1478,1491]]){
   for(const [name,start,count,n,mid,end] of [...fingers,...toes]){
    const hand=end!==undefined
    for(let i=0;i<count;i++){
     const id=start+i+(hand?handOffset:footOffset)
     let t=Math.floor(i/n)
     if(!hand&&t>=3)t=2+(rest[indices[id]][2]-rest[indices[id-i+n*2]][2])/.012
     const first=hand?smooth(-1.24,.97,t):smooth(-.89,1.17,t)
     const second=smooth(mid-1.79,mid+1.79,t)
     const last=hand?smooth(end-1.68,end+1.68,t):0
     const groups=[[hand?'Hand':'Hindfoot',1-first],[name+'Base',first-second],
      [name+(hand?'Mid':'Tip'),second-last],[name+'Tip',last]]
     weights[indices[id]]=groups.filter(([,w])=>w>1e-8).map(([k,w])=>[ids[prefix+k],w])
     stencil.add(id)
    }
   }
  }
  // Interpolate across the web loop before the first phalanx. These
  // vertices remain on their own finger's side of the web space.
  for(const [side,delta] of [['Left',0],['Right',1478]]){
   const root=new Map()
   for(const [name,start] of fingers.slice(1))for(let i=0;i<8;i++)root.set(start+i+delta,name)
   for(const face of mesh.binding.faces){
    const finger=face.find(i=>root.has(i))
    if(finger===undefined)continue
    for(const i of face)if(i-delta>=844&&i-delta<=875){
     const amount=.22
     weights[indices[i]]=[[ids[side+'Hand'],1-amount],[ids[side+root.get(finger)+'Base'],amount]]
     stencil.add(i)
    }
   }
  }
  // Each successive row spans the front, cap, back and inside of the
  // arm socket. The lower row is attached to both rib and arm. Preserve
  // shoulder lift separately from swing and assign the shaft as a unit.
  function row(start,mirror,swing,collar){
   for(const [side,offset] of [['Left',0],['Right',mirror]]){
    for(const [k,w] of swing.entries()){
     const i=start+k+offset
     const sh=collar?.[k]??1-w
     const half=1.4*Math.min(w,sh)
     const groups=[['Chest',1-w-sh],[side+'Shoulder',sh-half*.5],
      [side+'ArmSupport',half],[side+'UpperArm',w-half*.5]]
     weights[indices[i]]=groups.filter(([,v])=>v>1e-8).map(([name,v])=>[ids[name],v])
     stencil.add(i)
    }
   }
  }
  row(1434,1446,[0,.055,.19],[.08,.15,.25])
  row(1335,1459,[.06,.06,.08,.06,.05,.06,.105,.055,.15,.13],[.66,.88,.9,.88,.76,.52,.28,.10,.25,.34])
  row(571,1478,[.37,.43,.43,.42,.41,.43,.475,.445,.42,.43],[.59,.57,.57,.58,.56,.49,.36,.26,.30,.44])
  row(581,1478,[.81,.82,.83,.84,.84,.82,.79,.82,.8,.81])
  row(591,1478,[.985,.995,.985])
  row(594,1478,Array(16).fill(1))
  if(mesh.head.level){
   // Evaluate inserted edges on their own parent edge. Never average
   // across a web just because two fingertips are close in space.
   const combine=list=>{
    const v=new Map()
    for(const i of list)for(const [j,w] of weights[indices[i]])v.set(j,(v.get(j)??0)+w)
    const rows=[...v].sort((a,b)=>b[1]-a[1]).slice(0,4)
    const sum=rows.reduce((s,q)=>s+q[1],0)
    return rows.map(([id,w])=>[id,w/sum])
   }
   for(const [i,face] of mesh.binding.faces.entries()){
    if(mesh.regions[i*4]!=='body')break
    if(!face.some(v=>stencil.has(v)))continue
    weights[mesh.f[i*4][2]]=combine(face)
    for(let k=0;k<4;k++)weights[mesh.f[i*4+k][1]]=combine([face[k],face[(k+1)%4]])
   }
  }
  const link=[]
  for(const p of ['Left','Right'])for(const [joint,id,fraction,mix] of supports)if(mix)
   link[ids[p+joint]]={id:ids[p+id],fraction,mix:mix+(joint==='LowerLeg'?.34*knee:joint==='LowerArm'?.116*elbow:joint==='UpperLeg'?-.25*hip:0)}
  for(const w of weights){
   const shared=[]
   for(const q of w){
    const l=link[q[0]]
    if(!l)continue
    const parent=w.find(a=>a[0]===joints[q[0]].parent)
    if(!parent)continue
    const {id,mix,fraction:f}=l
    const amount=mix*Math.min(parent[1]/(1-f),q[1]/f)
    if(amount<1e-6)continue
    parent[1]-=(1-f)*amount
    q[1]-=f*amount
    shared.push([id,amount])
   }
   if(shared.length){
    w.push(...shared)
    w.sort((a,b)=>b[1]-a[1])
    if(w.length>4){
     w.length=4
     const total=w.reduce((a,v)=>a+v[1],0)
     for(const t of w)t[1]/=total
    }
   }
  }
  // The foot can tilt below a planted shank. Fade only through the
  // hindfoot, leaving the entire forefoot rigid up to the toe bases.
  for(const [i,w] of weights.entries()){
   const p=rest[i]
   if(!p||p[1]>.16)continue
   const side=p[0]>0?'Left':'Right'
   const slot=w.find(pair=>pair[0]===ids[side+'Foot'])
   if(!slot)continue
   const part=smooth(.129,.052,p[1]-.28*p[2])
   if(!part)continue
   const target=ids[side+'Hindfoot'],previous=w.find(pair=>pair[0]===target)
   if(!previous&&part===1)slot[0]=target
   else{
    if(previous)previous[1]+=part*slot[1]
    else w.push([target,part*slot[1]])
    if(part===1)w.splice(w.indexOf(slot),1)
    else slot[1]*=1-part
   }
  }
  // Blend twist progressively along the shaft. The shoulder and inside
  // elbow move with swing while full twist reaches the next joint.
  for(const side of ['Left','Right'])for(const [joint,start,half,lo,hi] of [
   ['UpperArm','ArmSwing','ArmRoll',.066,.212],['LowerArm','ElbowSwing','ForearmRoll',.27,.42]
  ]){
   const target=ids[side+joint]
   for(let i=0;i<weights.length;i++){
    const w=weights[i],slot=w.find(e=>e[0]===target)
    if(!slot)continue
    const [x,y]=rest[i],u=(Math.abs(x)-.147)*.748+(1.421-y)*.664
    const f=2*smooth(lo,hi,u)
    if(f>=2)continue
    slot[0]=ids[side+(f<1?start:half)]
    const share=slot[1]*(f<1?f:f-1)
    if(share>1e-7){
     slot[1]-=share
     w.push([f<1?ids[side+half]:target,share])
     w.sort((a,b)=>b[1]-a[1])
     if(w.length>4){
      w.length=4
      const sum=w.reduce((a,q)=>a+q[1],0)
      for(const q of w)q[1]/=sum
     }
    }
   }
  }
  const hands={}
  for(const [side,offset] of [['Left',0],['Right',1478]]){
   const at=i=>points[indices[i+offset]]
   hands[side]=fingers.map(([,start,count],i)=>i&&{
    pad:at([0,750,749,748,763][i]),
    tips:Array.from({length:15},(_,j)=>at(start+count-1-j))
   })
  }
  return {joints,ids,weights,hands,axes,rest,points,compression:{elbow,knee}}
 }

 function evaluate(rig,input={}){
  const pose=normalize(input)
  const {joints,ids}=rig
  const angle={Hips:euler(pose.pelvisTilt,pose.pelvisYaw,pose.pelvisRoll)}
  for(const [name,w] of [['Spine',.6],['Chest',.4]])
   angle[name]=euler(w*pose.lean,w*pose.turn,w*pose.bend)
  for(const [name,w] of [['Neck',.42],['Head',.58]])
   angle[name]=euler(w*pose.headPitch,w*pose.headYaw,w*pose.headRoll)
  for(const s of [1,-1]){
   const prefix=s===1?'Left':'Right',p={...pose,...pose[s===1?'left':'right']}
   const q=k=>joints[ids[prefix+k]].position
   const arm=unit(sub(q('LowerArm'),q('UpperArm'))),fore=unit(sub(q('Hand'),q('LowerArm')))
   // Mirror rotation axes as axial vectors. The ankle follows the
   // malleoli and the wrist flexes toward the palm.
   const axis=([x,y,z])=>[x,s*y,s*z]
   const flex=unit(blend(unit(cross(arm,Z)),axis(rig.axes.elbow),.36))
   const palmward=mul([s*rig.axes.dorsal[0],rig.axes.dorsal[1],rig.axes.dorsal[2]],-1)
   const wrist=unit(cross(fore,palmward)),tilt=unit(cross(fore,mul(wrist,-s)))
   angle[prefix+'Shoulder']=rot(Z,s*p.clavicle)
   const reach=euler(-p.armForward,0,s*p.armRaise)
   const bend=product(rot(Z,s*p.elbowSide),rot(flex,p.elbow))
   angle[prefix+'ArmSwing']=reach
   angle[prefix+'ElbowSwing']=bend
   angle[prefix+'ArmRoll']=product(reach,rot(arm,.5*s*p.armTwist))
   angle[prefix+'ForearmRoll']=product(bend,rot(fore,.5*s*p.forearmTwist))
   angle[prefix+'UpperArm']=product(reach,rot(arm,s*p.armTwist))
   angle[prefix+'LowerArm']=product(bend,rot(fore,s*p.forearmTwist))
   // Split the requested rotation across the two carpal rows while
   // preserving the exact final hand orientation, even when combined.
   const target=product(rot(wrist,p.wrist),rot(tilt,p.wristRoll))
   const share=.54-.15*smooth(-45,55,p.wrist||0)
   const proximal=product(rot(wrist,share*p.wrist),rot(tilt,.32*p.wristRoll))
   angle[prefix+'Carpus']=proximal
   angle[prefix+'Hand']=product([-proximal[0],-proximal[1],-proximal[2],proximal[3]],target)
   angle[prefix+'UpperLeg']=euler(-p.hipForward,s*p.hipTwist,s*p.hipSpread)
   angle[prefix+'LowerLeg']=rot(axis(rig.axes.knee),p.knee)
   angle[prefix+'Foot']=product(rot(Z,s*p.footLevel),product(rot(Y,s*p.footTurn),rot(axis(rig.axes.ankle),p.ankle)))
   angle[prefix+'Hindfoot']=rot(axis(rig.axes.hindfoot),-p.footRoll)
   if(ids[prefix+'IndexBase']!==undefined){
    const along=unit(sub(q('MiddleMid'),q('Hand')))
    const across=unit(sub(q('IndexBase'),q('LittleBase')))
    const palm=mul(unit(cross(along,across)),s)
    for(const [j,[name]] of fingers.entries()){
     const key=lower(name),curl=p[key+'Curl']??0
     const direction=unit(sub(q(name+'Mid'),q(name+'Base')))
     const axis=unit(cross(direction,palm))
     // Opposition combines a sweep across the palm, flexion and a roll of
     // the thumb pad. A pure in-plane sweep buckles the first web space.
     const oppose=j?0:p.thumbOpposition??0
     const fan=j?[0,1,0,-.75,-1.65][j]*(p.spread??0):-.23*oppose
     const input=degrees=>[
      product(rot(palm,s*fan),rot(axis,(p[key+'Base']??degrees*(j?.84:.42))+.78*oppose)),
      rot(axis,p[key+'Mid']??degrees*(j?1:.72)),rot(axis,p[key+'Tip']??degrees*.65)]
     let use=curl
     const hand=rig.hands?.[prefix][j]
     // A coupled curl ends as the fingertip presses into the palm. Measure
     // it in hand space so wrist motion and arm twist cannot alter the stop.
     if(hand&&curl>52&&['Base','Mid','Tip'].every(k=>p[key+k]===undefined)){
      const base=q(name+'Base'),mid=q(name+'Mid'),tip=q(name+'Tip')
      const distance=degrees=>{
       const [a,b,c]=input(degrees)
       const r=product(a,b),moved=add(add(base,rotate(a,sub(mid,base))),rotate(r,sub(tip,mid)))
       const n=product(r,c)
       const local=rotate([-n[0],-n[1],-n[2],n[3]],palm)
       return dot(palm,sub(moved,q('Hand')))+Math.min(...hand.tips.map(v=>dot(local,sub(v,tip))))
      }
      const press=Math.max(.051*Math.hypot(...sub(base,q('Hand'))),.78*dot(palm,sub(hand.pad,q('Hand'))))
      let lo=52,hi=Math.min(curl,106)
      if(distance(hi)<press){
       for(let k=0;k<9;k++){
        const t=.5*(hi+lo)
        if(distance(t)>press)lo=t
        else hi=t
       }
       use=lo
      }
     }
     const [base,bend,tip]=input(use)
     angle[prefix+name+'Base']=oppose?product(base,rot(direction,s*.4*oppose)):base
     angle[prefix+name+'Mid']=bend
     angle[prefix+name+'Tip']=tip
    }
    for(const [name] of toes){
     const lift=(p.toeLift??0)+(name==='BigToe'?(p.bigToeLift??0):0)
     angle[prefix+name+'Base']=rot(X,-lift)
     angle[prefix+name+'Tip']=rot(X,p.toeCurl)
    }
   }
  }
  if(ids.LeftArmSupport!==undefined)for(const p of ['Left','Right'])for(const [joint,id,fraction] of supports){
   const a=angle[p+(joint==='UpperArm'?'ArmSwing':joint==='LowerArm'?'ElbowSwing':joint)]||I
   const q=a[3]<0?a.map(x=>-x):a
   angle[p+id]=unit(blend(I,q,fraction))
  }
  const transforms=[]
  for(const {name,parent,position:rest} of joints){
   const local=angle[name]||I
   const parentQ=parent<0?I:transforms[parent].rotation
   const rotation=product(parentQ,local)
   const position=parent<0?rest:add(transforms[parent].position,rotate(parentQ,sub(rest,joints[parent].position)))
   const translation=sub(position,rotate(rotation,rest))
   transforms.push({name,position,local,rotation,translation})
  }
  const point=(q,i=ids.Head)=>add(rotate(transforms[i].rotation,q),transforms[i].translation)
  function skin(v,i){
   const weights=rig.weights[i]
   if(weights.length===1)return point(v,weights[0][0])
   const q=[0,0,0]
   for(const [bone,w] of weights){
    const t=point(v,bone)
    for(let k=0;k<3;k++)q[k]+=w*t[k]
   }
   return q
  }
  return {transforms,point,skin}
 }
 // Only the closing surfaces at the same hinge may compress. A concave
 // quad, a collision with the other limb or the outside of the joint is
 // still an error. All masks are evaluated on the unscaled rest cage.
 function contactTest(rig,motion,posed){
  const {ids,weights,rest,joints}=rig
  const {transforms}=motion
  const length=v=>Math.hypot(...v)
  const centroid=(points,face)=>mean(face.map(i=>points[i]))
  return (type,a,b)=>{
   if(!b||(type!=='fold'&&type!=='crossing'))return
   const side=Math.sign(rest[a[0]]?.[0]),all=a.concat(b)
   if(!side||!all.every(i=>rest[i]&&side*rest[i][0]>0))return
   const prefix=side>0?'Left':'Right'
   const id=name=>ids[prefix+name]
   const joint=name=>transforms[id(name)].position
   const bind=name=>joints[id(name)].position
   const ref=[centroid(rest,a),centroid(rest,b)]
   const loc=[centroid(posed,a),centroid(posed,b)]
   const within=fn=>all.every(i=>fn(Math.abs(rest[i][0]),rest[i][1],rest[i][2]))
   function hinge(root,key,child,along,slack){
    const pivot=joint(key),upper=sub(pivot,joint(root)),lower=sub(joint(child),pivot)
    const u=unit(upper),v=unit(lower)
    const angle=Math.acos(Math.min(1,Math.max(-1,dot(u,v))))*180/Math.PI
    if(angle<65||angle>158)return false
    const [s,t]=ref.map(([x,y,z])=>along(Math.abs(x),y,z))
    if(Math.min(s,t)>slack||Math.max(s,t)<-slack)return false
    const thick=rig.compression[key==='LowerLeg'?'knee':'elbow']
    const close=unit(sub(v,u)),reach=.4+.23*thick+.31*smooth(103-22*thick,148,angle)
    const max=type==='fold'?.29+.13*thick:reach
    return loc.every((q,i)=>{
     const d=sub(q,pivot)
     return dot(d,close)>0&&length(d)<max*length((i?t:s)>0?lower:upper)
    })
   }
   if(within((x,y,z)=>x<.22&&y>.19&&y<.81&&z<.034)&&
    hinge('UpperLeg','LowerLeg','Foot',(x,y)=>.503-y,.021)&&ref.every(p=>p[2]<.01))return 'knee'
   if(within((x,y)=>x>.159&&y>1.085&&y<1.416)&&
    hinge('UpperArm','LowerArm','Hand',(x,y)=>(x-.147)*.748+(1.421-y)*.664-.244,.012))return 'elbow'
   if(within((x,y,z)=>x>.08&&x<.236&&y>1.237&&y<1.417&&z>-.084&&z<.068)){
    const arm=unit(sub(joint('LowerArm'),joint('UpperArm')))
    const down=rotate(transforms[ids.Chest].rotation,[0,-1,0])
    const [s,t]=ref.map(p=>Math.abs(p[0]))
    if(dot(arm,down)>.72&&Math.min(s,t)<.148&&Math.max(s,t)>.137&&
     ref.every(([x,y])=>y<1.393&&(Math.abs(x)-.147)*.664-(1.421-y)*.748<-.007))return 'armpit'
   }
   if(!within((x,y)=>x>.443&&y<1.168))return
   // Finger and palm contacts use the actual palm plane. Arm twist,
   // wrist flexion and mirrored poses must not swap palm and dorsum.
   const hand=bind('Hand'),span=length(sub(bind('MiddleBase'),hand))
   const normal=mul(unit(cross(sub(bind('MiddleMid'),hand),sub(bind('IndexBase'),bind('LittleBase')))),side)
   const palm=rotate(transforms[id('Hand')].rotation,normal)
   const depth=i=>dot(palm,sub(posed[i],joint('Hand')))/span
   const roles=face=>{
    const sums=new Map()
    for(const i of face)for(const [j,w] of weights[i]){
     const key=joints[j].name.slice(prefix.length).replace(/Support$/,'')
     sums.set(key,(sums.get(key)||0)+w)
    }
    return [...sums].sort((a,b)=>b[1]-a[1])[0][0]
   }
   const labels=[roles(a),roles(b)]
   for(const [key] of fingers){
    const flex=segment=>2*Math.acos(Math.min(1,Math.abs(transforms[id(key+segment)].local[3])))*180/Math.PI
    if(!labels.some(name=>name.startsWith(key)))continue
    if(labels.includes('Hand')&&labels.includes(key+'Tip')&&flex('Mid')>=48&&flex('Base')>=30){
     const tip=labels[0]==='Hand'?b:a
     if(type==='crossing'&&tip.every(i=>depth(i)>.015)&&all.every(i=>depth(i)>-.025))return 'palm'
    }
    if(!labels.every(name=>name.startsWith(key)))continue
    for(const seg of ['Mid','Tip']){
     const t=flex(seg)
     if(t<45||t>120)continue
     const p=bind(key+seg),q=joint(key+seg)
     if(all.every(i=>length(sub(posed[i],q))<.225*span)&&
      ref.every((_,i)=>dot(sub(centroid(rig.points,i?b:a),p),normal)>0))return 'finger'
    }
   }
  }
 }
 function preview(mesh,rig,input,look){
  const motion=evaluate(rig,input),positions=mesh.positions.map(motion.skin)
  const local=q=>q.map((x,k)=>(x-mesh.offset[k])/mesh.scale)
  const v=positions.map(local)
  const result={...mesh,v,positions,skin:null,neckNormals:null,posed:true}
  result.foldContact=contactTest(rig,motion,positions)
  // Move every face attachment with the head, including iris UVs and lashes.
  if(look)result.look={...look,objs:look.objs.map((part,i)=>({
   ...part,facets:null,gl:null,tangents:null,
   v:i?part.v.map(q=>local(motion.point(mesh.world(q)))):v
  }))}
  return result
 }
 return {bind,skeleton,evaluate,preview,normalize,limb,fine,trunk,poses,correspondence}
}
if(typeof module!=='undefined')module.exports=StandingRig
