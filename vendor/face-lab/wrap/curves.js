// Editable image-space guides. All coordinates are in the cropped source.
function BodyCurves(){
 const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b))
 const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
 const mix=(a,b,t)=>a+(b-a)*t
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 const unit=(x,y)=>{const d=Math.hypot(x,y)||1;return [x/d,y/d]}
 const names={
  Neck:['Neck column','#e93832'],Trapezius:['Trapezius slope','#bd4dba'],Shoulder:['Shoulder cap','#1268db'],Upper:['Outer upper arm','#005579'],Axilla:['Inner upper arm','#123a56'],
  Forearm:['Outer forearm','#59bb18'],Flexor:['Inner forearm','#1c692e'],Rib:['Rib cage to waist','#e3a700'],
  Bust:['Bust and lower arc','#00892b'],Hip:['Waist to hip','#00bdb7'],Thigh:['Outer thigh','#83cb12'],
  Adductor:['Inner upper thigh','#681552'],Knee:['Inner thigh to knee','#15864a'],
  Calf:['Outer lower leg','#167cef'],Shin:['Inner lower leg','#195783']
 }
 const profile={
  Throat:['Front neck','#00c4b4'],Nape:['Nape','#aa89c7'],Thorax:['Rib cage behind bust','#cc27e5'],
  Chest:['Bust slope and apex','#ec1247'],Underbust:['Lower bust arc','#ce1247'],
  Back:['Upper back to waist','#175af7'],Abdomen:['Abdomen','#a6b407'],Seat:['Seat','#22ba35'],
  Quad:['Front thigh','#678c17'],Hamstring:['Rear thigh','#30587f'],
  Kneecap:['Front knee','#a52d6d'],Popliteal:['Knee fold','#794289'],
  FrontShin:['Shin to ankle','#b37287'],RearCalf:['Calf to ankle','#863598']
 }
 const reversed=new Set(['Axilla','Flexor','Adductor','Knee','Shin','Nape','Back','Seat','Hamstring','Popliteal','RearCalf'])
 const keys=view=>view==='side'?profile:names
 function clean(lines,view){
  if(!lines||typeof lines!=='object'||Array.isArray(lines))throw Error('Use named body curves.')
  const out={}
  for(const [k,c] of Object.entries(lines)){
   if(!Object.hasOwn(keys(view),k)||!Array.isArray(c?.points)||c.points.length<2||c.points.length>40||
      ['locked','enabled'].some(v=>v in c&&typeof c[v]!=='boolean'))throw Error('Check the curve name, flags and point count.')
   const points=c.points.map(q=>{
    if(!Array.isArray(q)||![2,3].includes(q.length)||!q.every(Number.isFinite)||Math.abs(q[0])>1e6||Math.abs(q[1])>1e6||
     q[2]<0||q[2]>1)throw Error('Use curve points [x, y, confidence] in image pixels.')
    return [q[0],q[1],q[2]??1]
   })
   out[k]={points,locked:!!c.locked,enabled:c.enabled!==false}
  }
  return out
 }
 // Interpolating Hermite splines. Limit the tangent length on unequal spans.
 function at(points,t){
  const i=clamp(Math.floor(t),0,points.length-2),u=clamp(t-i)
  const a=points[i],b=points[i+1],p=points[i-1]||a,q=points[i+2]||b,d=dist(a,b)
  const f=d/(dist(p,a)+d||1),g=d/(dist(b,q)+d||1)
  return [0,1].map(k=>mix(a[k],b[k],u*u*(3-2*u))+u*(1-u)*((1-u)*(b[k]-p[k])*f-u*(q[k]-a[k])*g))
   .concat(mix(a[2],b[2],u))
 }
 function sample(c,n=5){
  const a=c.points
  return Array.from({length:(a.length-1)*n+1},(_,i)=>at(a,i/n))
 }
 const links=[['Trapezius','Shoulder'],['Shoulder','Upper'],['Upper','Forearm'],['Axilla','Flexor'],['Rib','Hip'],['Hip','Thigh'],['Thigh','Calf'],['Adductor','Knee'],['Knee','Shin']]
 const connections=lines=>{
  const chain=keys=>keys.slice(1).map((k,i)=>[keys[i],k])
  if(lines.Thorax||lines.Underbust||lines.Hamstring||lines.Kneecap||lines.Popliteal||lines.Throat||lines.Nape)
   return [...chain(['Nape','Back','Seat','Hamstring','Popliteal','RearCalf']),
    ...chain(['Throat','Thorax','Abdomen','Quad','Kneecap','FrontShin']),
    ['Throat','Chest'],['Chest','Underbust']]
  const path=[lines.Trapezius?'Trapezius':'Neck','Shoulder','Upper'].filter(k=>lines[k])
  return chain(path).concat(links.slice(2),[['Chest','Abdomen'],['Back','Seat'],['Quad','FrontShin'],['Seat','RearCalf']])
 }
 function move(lines,k,i,p){
  const a=lines[k]
  if(!a||a.locked)return false
  const edits=[[k,i,p]]
  // The throat branches into two guides at the clavicle.
  for(const [name,index] of edits)for(const [u,v] of connections(lines)){
   if(!lines[u]||!lines[v])continue
   const next=name===u&&index===lines[u].points.length-1?v:name===v&&index===0?u:null
   if(next&&!edits.some(([key])=>key===next))edits.push([next,next===v?0:lines[next].points.length-1,p])
  }
  if(edits.some(([name])=>lines[name].locked))return false
  for(const [name,j,pt] of edits)lines[name].points[j]=pt.slice()
  return true
 }
 function trace(obs,view,mask){
  const p=obs.points,H=p.ground[1]-p.crown[1],L=p.ground[1]-p.chin[1],side=view==='side'
  const cx=p.ground[0],out={},width=(k,d)=>obs.widths?.[k]?.[0]??d*L
  const mid=(k,j,d)=>p['left'+k]&&p['right'+k]?(p['left'+k][j]+p['right'+k][j])/2:d
  const sh=mid('Shoulder',1,p.chin[1]+.073*L),hip=mid('Hip',1,p.chin[1]+.39*L)
  const span=clamp(hip-sh,.19*L,.49*L)
  // Probe from inside to outside. In ambiguous regions keep an unweighted
  // guide so hair, armour and the far side of a gap do not become anatomy.
  function snap(x,y,nx,ny,band,weight=.58,probe=mask?.inside){
   if(!mask||!weight)return [x,y,0]
   const offsets=[],step=Math.max(.6,H/1750)
   for(const t of [-.004,0,.004]){
    const X=x-t*H*ny,Y=y+t*H*nx,inside=d=>probe(X+nx*d,Y+ny*d)
    let best=Infinity
    for(let d=-band;d<=band;d+=step){
     if(Math.abs(d)<Math.abs(best)&&inside(d-step)&&!inside(d)&&inside(d-.005*L)&&!inside(d+.004*L))best=d-step/2
    }
    if(isFinite(best))offsets.push(best)
   }
   if(offsets.length<2||Math.max(...offsets)-Math.min(...offsets)>.012*L)return [x,y,0]
   const v=offsets.reduce((s,d)=>s+d,0)/offsets.length
   return [x+nx*v,y+ny*v,weight*(1-.42*Math.abs(v)/band)]
  }
  const add=(k,points)=>{out[k]={points,enabled:true,locked:false}}
  if(side){
   const dir=obs.direction??1,center=p.pelvis?.[0]??cx
   const yk=mid('Knee',1,mix(hip,p.ground[1],.45)),ya=mid('Ankle',1,p.ankle?.[1]??p.ground[1]-.055*L)
   const section=(s,y,d,w=.43,band=.041)=>snap(center+dir*s*d*L,y,dir*s,0,band*L,w)
   const front=(t,d,w)=>section(1,sh+span*t,d,w)
   const rear=(t,d)=>section(-1,sh+span*t,d)
   const joint=sh-.092*span
   const start=Math.min(joint-.018*L,p.chin[1]-.015*L)
   add('Throat',[section(1,start,.018,.15,.018),section(1,mix(start,joint,.6),.015,.23,.016),front(-.092,.035,.19)])
   add('Nape',[section(-1,start,.042,.12,.016),section(-1,mix(start,joint,.6),.046,.18,.02),rear(-.092,.05)])
   // The inner support is inferred, never snapped to the visible bust.
   add('Thorax',[front(-.092,.035,.19),front(.08,.054,0),front(.29,.071,0),front(.46,.073,0),front(.61,.069,.27)])
   const depth=clamp(.061+width('chestRelief',.05)/L,.08,.235)
   add('Chest',[front(-.092,.035,.19),front(.04,.063),front(.16,depth*.83),front(.28,depth)])
   add('Underbust',[front(.28,depth),front(.36,depth*.94),front(.43,depth*.76,.24),front(.46,.073,0),front(.40,.047,0)])
   add('Abdomen',[front(.61,.069),front(.73,.068),front(.86,.064),front(.98,.057)])
   add('Back',[rear(-.092,.05),rear(.11,.066),rear(.31,.062),rear(.51,.044),rear(.61,.042)])
   add('Seat',[rear(.61,.042),rear(.82,.071),rear(1,.089),rear(1.12,.085),rear(1.22,.073)])
   const leg=(s,y,r)=>section(s,y,r,.4)
   const thigh=t=>mix(hip,yk,t),shin=t=>mix(yk,ya,t)
   add('Quad',[front(.98,.057),leg(1,thigh(.22),.064),leg(1,thigh(.55),.052),leg(1,thigh(.93),.036)])
   add('Hamstring',[rear(1.22,.073),leg(-1,thigh(.47),.062),leg(-1,thigh(.77),.04),leg(-1,yk,.03)])
   add('Kneecap',[leg(1,thigh(.93),.036),leg(1,yk,.036),leg(1,shin(.09),.031),leg(1,shin(.17),.021)])
   add('Popliteal',[leg(-1,yk,.03),leg(-1,shin(.07),.034),leg(-1,shin(.16),.045)])
   add('FrontShin',[leg(1,shin(.17),.021),leg(1,shin(.4),.014),leg(1,shin(.72),.008),leg(1,ya,.009)])
   add('RearCalf',[leg(-1,shin(.16),.045),leg(-1,shin(.36),.059),leg(-1,shin(.56),.054),leg(-1,shin(.83),.037),leg(-1,ya,.038)])
  }else for(const [s,d] of [['left',1],['right',-1]]){
   const point=(k,x,y)=>p[s+k]??[cx+d*x*L,y,.08]
   const A=point('Shoulder',.092,sh),B=point('Elbow',.17,sh+.50*span),C=point('Wrist',.25,hip)
   const D=point('Hip',.059,hip),E=point('Knee',.066,mix(hip,p.ground[1],.45)),F=point('Ankle',.063,p.ground[1]-.055*L)
   const [nx,ny]=unit(d*(B[1]-A[1]),d*(A[0]-B[0]))
   const r=.5*width('upperArmWidth',.052),u=.5*width('forearmWidth',.045),w=.5*width('wristWidth',.026)
   const cap=[A[0]-d*.010*L,A[1]-r]
   const edge=(a,b,t,r,sign=1)=>{
    const [x,y]=unit(d*(b[1]-a[1]),d*(a[0]-b[0]))
    return snap(mix(a[0],b[0],t)+sign*r*x,mix(a[1],b[1],t)+sign*r*y,sign*x,sign*y,
     Math.min(.035*L,Math.max(r*.76,.012*L)),Math.min(a[2],b[2])<.2?.28:.64)
   }
   const waist=width('waist',.14)/2,pelvis=width('pelvis',.216)/2,rib=width('rib',.16)/2
   const torso=(t,v,weight=.56)=>snap(cx+d*v,sh+t*span,d,0,Math.min(.038*L,v*.32),weight)
   const throat=width('neckWidth',.053)*.5
   // Follow the top edge inward from the shoulder. A loose arm estimate
   // often puts the original throat probes below the clavicle.
   const top=snap(...cap,0,-1,.051*L)
   const start=p.chin[1]+.006*L
   const rise=Math.max(.008*L,top[1]-start)
   const throatEdge=snap(cx+d*throat,start,d,0,.019*L,.58,mask?.ink)
   // Only the exposed side follows the mask. The outward turn belongs
   // to the trapezius, which runs behind the front of the neck.
   const base=snap(mix(cx,throatEdge[0],.98),start+.23*rise,d,0,.012*L,.58,mask?.ink)
   const root=snap(mix(throatEdge[0],top[0],.115),start+.61*rise,d*.74,-.67,.011*L,.48,mask?.ink)
   const slope=snap(mix(throatEdge[0],top[0],.44),top[1]-.18*rise,d*.24,-.97,.022*L)
   add(s+'Neck',[throatEdge])
   add(s+'Trapezius',[base,root,slope,top])
   const shoulder=t=>snap(A[0]+d*1.18*r*Math.sin(t),A[1]-r*Math.cos(t),d*Math.sin(t),-Math.cos(t),r*.95)
   const deltoid=edge(A,B,.26,r*1.12)
   // Probe the lateral edge above a sleeve separately. In a T stance
   // this section follows the top of the arm instead of the image row.
   const rim=shoulder(1.13)
   const outer=B[1]-A[1]>.45*dist(A,B)?snap(A[0]+d*1.32*r,A[1],d,0,r*.85,.74):edge(A,B,.14,r*1.11)
   const bend=outer[2]>0&&outer[1]>=rim[1]&&outer[1]<=deltoid[1]&&d*(outer[0]-rim[0])>=0?outer:
    [mix(rim[0],deltoid[0],.45),mix(rim[1],deltoid[1],.45),0]
   add(s+'Shoulder',[top,shoulder(.57),rim,bend,deltoid])
   add(s+'Upper',[deltoid,edge(A,B,.44,r*1.05),edge(A,B,.62,r),edge(A,B,1,u*.86)])
   add(s+'Axilla',[edge(A,B,.22,r*1.08,-1),edge(A,B,.49,r,-1),edge(A,B,.8,r*.91,-1),edge(A,B,1,u*.87,-1)])
   for(const [k,prev,z] of [['Forearm','Upper',1],['Flexor','Axilla',-1]])
    add(s+k,[out[s+prev].points.at(-1),edge(B,C,.25,u,z),edge(B,C,.5,u*.92,z),edge(B,C,.76,mix(u,w,.62),z),edge(B,C,1,w,z)])
   add(s+'Rib',[torso(.13,rib,0),torso(.31,rib,0),torso(.47,rib*.96),torso(.58,waist)])
   const bust=Math.max(.98*rib,width('breast',.178)*.5)
   add(s+'Bust',[torso(.11,rib,0),torso(.22,bust),torso(.31,bust),torso(.39,bust*.84,.32),torso(.43,bust*.57,0),torso(.38,bust*.15,0)])
   add(s+'Hip',[out[s+'Rib'].points.at(-1),torso(.7,mix(waist,pelvis,.24)),torso(.87,mix(waist,pelvis,.78)),torso(1.02,pelvis),torso(1.13,pelvis)])
   const th=width('thighWidth',.092)/2,kn=width('kneeWidth',.06)/2,calf=width('shinWidth',.063)/2,ank=width('ankleWidth',.034)/2
   add(s+'Thigh',[out[s+'Hip'].points.at(-1),edge(D,E,.31,th),edge(D,E,.56,th*.85),edge(D,E,.79,mix(th,kn,.75)),edge(D,E,.97,kn)])
   add(s+'Adductor',[edge(D,E,.14,th,-1),edge(D,E,.3,th,-1),edge(D,E,.52,th*.87,-1)])
   add(s+'Knee',[out[s+'Adductor'].points.at(-1),edge(D,E,.75,kn*1.13,-1),edge(D,E,.96,kn,-1),edge(E,F,.095,kn*.94,-1)])
   for(const [k,prev,z] of [['Calf','Thigh',1],['Shin','Knee',-1]])
    add(s+k,[out[s+prev].points.at(-1),edge(E,F,.21,calf*.97,z),edge(E,F,.39,calf,z),edge(E,F,.63,calf*.75,z),edge(E,F,.88,ank,z),edge(E,F,1,ank,z)])
  }
  // One editable half. Fold both observations about the source midline.
  // If evidence disagrees, show the estimate but leave it for review.
  if(!side)for(const k in names){
   const a=out['left'+k],b=out['right'+k]
   add(k,a.points.map(([x,y,w],i)=>{
    const [r,h,v]=b.points[i],q=2*cx-r,t=w+v?v/(w+v):.5
    const mismatch=dist([x,y],[q,h])
    return [Math.max(cx,mix(x,q,t)),mix(y,h,t),w*v>0?
     (w+v)*.5*(1-smooth(.013*L,.043*L,mismatch)):.72*(w+v)]
   }))
   delete out['left'+k];delete out['right'+k]
  }
  if(!side){
   // Infer the interior after folding so a covered side cannot skew the
   // lower column. Hollow controls do not count as edge measurements.
   const edge=out.Neck.points[0],turn=out.Trapezius.points[0],r=edge[0]-cx
   const end=Math.max(turn[1]+.004*L,out.Shoulder.points[0][1]+.003*L)
   const start=p.chin[1]-.46*r
   const slope=.075*r/(end-edge[1])
   const onLine=y=>[edge[0]-slope*(y-edge[1]),y,0]
   out.Neck.points=[onLine(start),edge,onLine(turn[1]),onLine(end)]
  }
  for(const [a,b] of connections(out))if(out[a]&&out[b])out[b].points[0]=[...out[a].points.at(-1)]
  return clean(out,view)
 }

 // Shape corrections in unposed metres. Both halves use identical coefficients.
 // A radial edit follows the local depth as well as the measured width.
 const n=39
 // Optional artist corrections on the reviewed surface. Evaluate these
 // in template space so the cage and all new loop vertices agree.
 const calfStations=[.148,.245,.34,.412,.463]
 const hipStations=[.70,.79,.86,.935]
 const shinStart=n+4+hipStations.length
 const extended=shinStart+2*calfStations.length
 // Additional depth controls on a front/back pair of rails. Interpolate
 // in template height and carry the last translation through the foot.
 const levels=[.113,.215,.338,.432,.507,.605,.752,.852,.948,1.08,1.177,1.302,1.406,1.471]
 const depthCount=extended+levels.length*2
 function bustEdit(field){
  if(!field)return 0
  return Math.max(...field.slice(31,34).map(Math.abs),...field.slice(n,n+4).map(Math.abs),
   ...field.slice(extended+11,extended+13).map(Math.abs))
 }
 function headDepth(field){
  return field?.length===depthCount ? .019*(field[extended+levels.length-1]+field[depthCount-1]):0
 }
 function depthBasis([sx,y,z],emit,joined=false){
  // The upper neck follows the head rigidly above the welded collar.
  if(joined&&y>1.454){
   const dz=.019*smooth(1.454,1.511,y)*smooth(.113,.061,Math.abs(sx))
   emit(extended+levels.length-1,0,0,dz)
   emit(depthCount-1,0,0,dz)
  }
  const x=Math.abs(sx)
  if(y>=1.511||x>=.249)return
  const trunk=smooth(.95,1.22,y)
  const band=smooth(.249-.099*trunk,.193-.079*trunk,x)*smooth(1.511,1.454,y)
  if(!band)return
  const h=Math.max(levels[0],y)
  const mid=.012-.034*smooth(.24,.35,h)*smooth(.54,.39,h)+.018*smooth(.46,.62,h)*smooth(.86,.71,h)
  const front=smooth(-.039,.04,z-mid)
  const anchor=smooth(.1,.16,y)
  for(let j=0;j<levels.length;j++){
   const d=Math.abs(levels[j]-h)
   if(d>.25)continue
   const taper=j===13?smooth(1.42,1.50,y):1
   const clavicle=1-.38*smooth(1.414,1.455,y)*smooth(1.495,1.466,y)*smooth(0,.03,z)
   const w=taper*band*clavicle*.038*Math.exp(-((d/(j===13 ? .085 : j===7 ? .058 : j<5 ? .083 : .104))**2))
   if(w<.000005)continue
   emit(extended+j,0,0,w*mix(.5,front,anchor))
   emit(extended+levels.length+j,0,0,w*mix(.5,1-front,anchor))
  }
 }
 function refinement(field){
  const active=(start,end,threshold)=>field?.length>=extended&&field.slice(start,end).some(v=>Math.abs(v)>threshold)
  return {bust:active(n,n+4,.5),calf:active(shinStart,extended,.001)||active(extended,extended+5,.18)||active(extended+levels.length,extended+levels.length+5,.18)}
 }
 function detail([sx,y,z],emit){
  const x=Math.abs(sx),s=Math.sign(sx)
  const bell=t=>Math.exp(-t*t)
  if(y>1.105&&y<1.445&&x<.16&&z>.02){
   // Move the lower return with the neighbouring tissue, fading across
   // the rib surface. The sternum and the upper arm stay in place.
   const side=smooth(.156,.121,x)*smooth(.006,.041,x)
   const front=smooth(.025,.082,z)
   const relief=smooth(.082,.127,z)*smooth(1.283,1.346,y)
   const drop=side*front*smooth(1.11,1.26,y)*smooth(1.44,1.292,y)*(1-.75*relief)
   emit(n,0,-.045*drop,.007*side*front*relief*smooth(1.436,1.37,y))
   const outer=smooth(.059,.115,x)*smooth(.155,.126,x)*smooth(.026,.07,z)
   emit(n+1,s*.020*outer*bell((y-1.388)/.036),0,0)
   emit(n+2,s*.019*outer*bell((y-1.312)/.038),0,0)
   emit(n+3,0,-.019*drop*smooth(.065,.101,x),0)
  }
  if(y>.59&&y<1.045&&x<.25){
   const flank=smooth(.074,.17,x)*smooth(.25,.20,x)*smooth(.59,.665,y)*smooth(1.045,.97,y)
   hipStations.forEach((t,i)=>emit(n+4+i,s*.016*flank*bell((y-t)/.062),0,0))
  }
  if(y>.108&&y<.56){
   // Two independent measurements at each level: common translation
   // of both edges, then the width about the local shin axis.
   const w=smooth(.108,.151,y)*smooth(.56,.47,y)*smooth(0,.045,x)
   calfStations.forEach((t,i)=>{
    const g=w*bell((y-t)/(i===0?.061:i===1?.078:i===2?.065:.048))
    emit(shinStart+i,s*.022*g,0,0)
    emit(shinStart+calfStations.length+i,s*(x-.111)*.29*g,0,0)
   })
  }
 }
 function validate(field){
  if(Array.isArray(field)&&field.length===37)field=field.concat(0,0)
  if(!Array.isArray(field)||![n,extended,depthCount].includes(field.length)||Array.from(field).some(v=>!Number.isFinite(v)||Math.abs(v)>1))
   throw Error('Invalid body contour field.')
  return field.slice()
 }
 function basis([sx,y,z],emit){
  if(y>=1.525||y<.11)return
  const x=Math.abs(sx),s=Math.sign(sx),u=(x-.147)*.748+(1.421-y)*.664
  const arm=smooth(.91,.96,y)*smooth(.135,.076,Math.abs((x-.147)*.664-(1.421-y)*.748))*Math.max(smooth(.193,.23,x),smooth(.133,.207,x)*smooth(1.16,1.32,y))
  const bell=t=>Math.exp(-t*t)
  const cap=smooth(1.525,1.455,y)
  // The throat and trapezius use separate weights below the welded ring.
  // Narrow the lower shaft before rolling out over the shoulder.
  if(y>1.44&&x<.16){
   const throat=smooth(.015,.033,x)*smooth(.062,.038,x)
   const taper=.0029*bell((y-1.521)/.007)+.0084*bell((y-1.506)/.009)
   emit(37,-s*throat*taper,0,0)
   emit(38,0,.013*smooth(.033,.072,x)*smooth(.153,.086,x)*smooth(1.44,1.49,y)*smooth(1.51,1.49,y),0)
  }
  if(y>1.14||arm){
   const reach=Math.max(arm,smooth(.04,.167,x)*smooth(1.28,1.43,y)*cap)
   emit(0,s*.026*reach,0,0)
   emit(1,0,.018*reach*bell(u/.09),0)
  }
  if(arm&&u<.45){
   const normal=(x-.147)*.664-(1.421-y)*.748+.004
   const w=arm*smooth(-.01,.09,u)*smooth(.45,.385,u)
   for(let i=0;i<7;i++){
    const g=w*bell((u-.05-.06*i)/.061)
    emit(2+i,s*.664*normal*.29*g,.748*normal*.29*g,(z+.017-.026*smooth(.2,.46,u))*.26*g)
   }
   for(let i=0;i<3;i++){
    const g=w*bell((u-.1-.13*i)/.12)*.018
    emit(34+i,s*.664*g,.748*g,0)
   }
  }
  if(y<.96){
   const w=smooth(.96,.78,y)*smooth(.11,.18,y)
   const x0=.106+.007*smooth(.58,.34,y),z0=.013-.032*smooth(.52,.37,y)+.015*smooth(.32,.12,y)
   for(let i=0;i<10;i++){
    const g=w*bell((y-.17-.075*i)/.076)
    emit(9+i,s*smooth(0,.041,x)*(x-x0)*.26*g,0,(z-z0)*.24*g)
   }
   for(let i=0;i<6;i++)emit(19+i,s*.021*w*smooth(0,.05,x)*bell((y-.21-.123*i)/.127),0,0)
  }
  if(y>.76&&y<1.45&&arm<1){
   const w=(1-arm)*smooth(.76,.91,y)*smooth(1.45,1.36,y)
   const tissue=smooth(.052,.102,z)*smooth(.008,.041,x)*smooth(.17,.126,x)*smooth(1.218,1.285,y)*smooth(1.433,1.36,y)
   for(let i=0;i<5;i++){
    const g=w*bell((y-.90-.111*i)/.105)*(1-tissue)
    emit(25+i,s*x*.135*g,0,z*.12*g)
   }
   const seat=w*smooth(-.018,-.09,z)*bell((y-.941)/.112)
   emit(30,0,0,-.04*seat)
   if(tissue){
    emit(31,s*(x-.05)*.29*tissue,(y-1.33)*.18*tissue,.022*tissue)
    emit(32,0,.019*tissue,0)
    emit(33,0,0,.03*tissue)
   }
  }
 }
 function warp(vertices,rest,field,frame){
  for(let i=0;i<vertices.length;i++){
   let [x,y,z]=vertices[i]
   const apply=(j,a,b,c)=>{
    const t=(field[j]??0)*frame
    x+=t*a;y+=t*b;z+=t*c
   }
   basis(rest[i],apply)
   if(field.length>=extended)detail(rest[i],apply)
   if(field.length===depthCount)depthBasis(rest[i],apply)
   vertices[i]=[x,y,z]
  }
 }
 // Measure the envelope of mesh edges along each guide normal. Restrict
 // candidates to the corresponding part of the undeformed template.
 function zones([sx,y,z]){
  const x=Math.abs(sx),u=(x-.147)*.748+(1.421-y)*.664
  if(sx<0||y<.066||y>1.57)return []
  const out=[]
  if(y>1.406&&y<1.54&&x<.081)out.push(z>-.03?'Throat':'Nape')
  if(y>1.13&&y<1.482&&x<.012&&z>0)out.push('Thorax')
  if(y>1.235&&y<1.397&&z>.066&&x>.016&&x<.133)out.push('Underbust')
  if(y>1.36&&y<1.504&&x<.125&&z<-.01)out.push('Back')
  if(y>=1.45&&y<1.51&&x<.13&&z>0)out.push('Chest')
  if(y<.57&&y>.40)out.push('Kneecap','Popliteal')
  if(y<.92&&y>.455)out.push('Hamstring')
  if(y>1.405&&x<.178)out.push('Neck','Trapezius')
  if(y>.96&&x>.123&&u<.47&&Math.abs((x-.147)*.664-(1.421-y)*.748)<.059){
   if(u<.17)out.push('Shoulder')
   if(u<.29)out.push('Upper')
   if(u>.035&&u<.29)out.push('Axilla')
   if(u>.168)out.push('Forearm','Flexor')
  }
  if(x<.16&&y>1.14&&y<1.45&&!(y>1.30&&x>.136&&z<.05)){
   if(z>.053&&y>1.24)out.push('Bust')
   else if(z<.063)out.push('Rib')
   out.push('Chest','Back')
  }
  if(y>.76&&y<1.2&&x<.211)out.push('Hip','Seat','Abdomen','Back')
  if(y<.925&&y>.424)out.push('Thigh','Adductor','Knee','Quad','Seat')
  if(y<.56)out.push('Calf','Shin','FrontShin','RearCalf')
  return out
 }
 function measure(mesh,rig,pose,observations,cameras,frame,locks=[],solve=true){
  const count=observations.side?.curves&&Object.keys(observations.side.curves).some(k=>['Throat','Nape','Thorax','Underbust','Hamstring','Kneecap','Popliteal'].includes(k))?depthCount:n
  const skin=rig.bind(mesh),motion=rig.evaluate(skin,pose),posed=mesh.positions.map(motion.skin)
  const edges={},rows=[],parts={}
  const column=observations.front?.curves?.Trapezius&&rig.correspondence(mesh).indices
  for(const f of mesh.f)for(let i=0;i<f.length;i++){
   const a=f[i],b=f[(i+1)%f.length],p=skin.rest[a],q=skin.rest[b]
   if(a>b||!p||!q)continue
   for(const k of zones(p.map((v,j)=>(v+q[j])*.5)))(edges[k]??=[]).push([a,b])
  }
  for(const [view,obs] of Object.entries(observations)){
   if(!obs.curves)continue
   const {translation:[tx,ty],scale,extent}=cameras[view],side=view==='side',dir=side?obs.direction:1
   const projected=posed.map(p=>[tx+scale*dir*p[side?2:0],ty-scale*p[1]])
   for(const [k,c] of Object.entries(obs.curves)){
    if(!c.enabled)continue
    const path=sample(c,3),sgn=dir*(reversed.has(k)?-1:1)
    // Below the turn a normal ray hits the shoulder. Compare with the
    // anterior mesh strip instead, ending at the clavicle.
    const rail=k==='Neck'&&column?[1258,1271,1352].map(i=>projected[column[i]]):null
    const stats=parts[k]={samples:0,matched:0,weight:0,maePx:0}
    for(let i=0;i<path.length;i++){
     const [x,y,w]=path[i],p=path[Math.max(i-1,0)],q=path[Math.min(i+1,path.length-1)]
     if(w<.06||dist(p,q)<1e-5)continue
     if(rail){
      const j=rail.findIndex(pt=>pt[1]>=y)
      if(j<=0)continue
      const a=rail[j-1],b=rail[j]
      const delta=mix(a[0],b[0],(y-a[1])/(b[1]-a[1]))-x
      stats.samples++;stats.matched++;stats.weight+=w;stats.maePx+=Math.abs(delta)*w
      rows.push([new Float64Array(count),delta/scale,w,Math.abs(delta)/extent])
      continue
     }
     stats.samples++
     const [dx,dy]=unit(q[0]-p[0],q[1]-p[1]),nx=sgn*dy,ny=-sgn*dx
     let best=-Infinity,hit
     for(const [a,b] of edges[k]??[]){
      const A=projected[a],B=projected[b],ta=(A[0]-x)*dx+(A[1]-y)*dy,tb=(B[0]-x)*dx+(B[1]-y)*dy
      if(ta*tb>0||ta===tb)continue
      const t=ta/(ta-tb),d=(mix(A[0],B[0],t)-x)*nx+(mix(A[1],B[1],t)-y)*ny
      if(d>best&&Math.abs(d)<.075*extent){best=d;hit=[a,b,t]}
     }
     if(!hit)continue
     stats.matched++;stats.weight+=w;stats.maePx+=Math.abs(best)*w
     const row=new Float64Array(count)
     if(solve){
      const [a,b,t]=hit,j=t<.5?a:b
      const rest=skin.rest[a].map((v,i)=>mix(v,skin.rest[b][i],t))
      const project=(index,X,Y,Z)=>{
       if(index===37||(index===38&&k!=='Trapezius')||(k==='Neck'&&obs.curves.Trapezius))return
       const r=motion.skin([X,Y,Z].map((v,i)=>mesh.positions[j][i]+v),j)
       row[index]=frame*(nx*dir*(r[side?2:0]-posed[j][side?2:0])-ny*(r[1]-posed[j][1]))
      }
      basis(rest,project)
      if(side&&count===depthCount)depthBasis(rest,project,true)
     }
     rows.push([row,best/scale,w,Math.abs(best)/extent])
    }
    stats.maePx=stats.matched?stats.maePx/stats.weight:null
   }
  }
  let sum=0,total=0
  for(const [,,w,d] of rows){sum+=w*d;total+=w}
  const report={parts,matched:rows.length,relative:total?sum/total:null}
  if(!solve||!total)return {report}
  // Regularized least squares with robust weights and neighbouring-knot penalties.
  const A=Array.from({length:count},()=>new Float64Array(count+1))
  for(const [row,d,w,r] of rows)for(let i=0;i<count;i++)if(row[i]){
   const h=row[i]*w*w*Math.min(1,.021/Math.max(1e-8,r))
   for(let j=0;j<count;j++)A[i][j]+=h*row[j]
   A[i][count]-=h*d
  }
  for(let i=0;i<count;i++)A[i][i]+=.00024
  for(const [a,b] of [[2,8],[9,18],[19,24],[25,29],[34,36]])for(let j=a;j<b;j++){
   A[j][j]+=.00035;A[j+1][j+1]+=.00035;A[j+1][j]-=.00035;A[j][j+1]-=.00035
  }
  const bands={neck:[38,38],armAxis:[34,36],shoulder:[0,1],armWidth:[2,8],upperArmWidth:[2,5],forearmWidth:[5,8],legWidth:[9,18],
   shinWidth:[9,13],kneeWidth:[12,15],thighWidth:[14,18],kneeSpacing:[19,24],pelvis:[25,26],waist:[26,28],
   rib:[28,29],glutes:[30,30],breast:[31,33]}
  if(count===depthCount){
   for(const first of [extended,extended+levels.length])for(let j=0;j<levels.length;j++){
    const i=first+j
    A[i][i]+=.00036
    if(j>0){
     A[i][i]+=.0006;A[i-1][i-1]+=.0006;A[i-1][i]-=.0006;A[i][i-1]-=.0006
    }
    const region=j===13?'neck':j<4?'shinWidth':j===4?'kneeWidth':j<8?'thighWidth':j===8?'pelvis':j<11?'waist':'rib'
    if(locks.includes(region)||locks.includes('legWidth')&&j<8||locks.includes('glutes')&&j===8&&first>extended)A[i][i]+=1e8
   }
  }
  for(const k of locks)if(bands[k])for(let i=bands[k][0];i<=bands[k][1];i++)A[i][i]+=1e8
  for(let i=0;i<count;i++){
   const d=A[i][i]
   for(let j=i;j<=count;j++)A[i][j]/=d
   for(let k=0;k<count;k++)if(k!==i){
    const v=A[k][i]
    for(let j=i;j<=count;j++)A[k][j]-=v*A[i][j]
   }
  }
  return {report,field:A.map(r=>clamp(r[count]*.85,-1,1))}
 }
 // Source section targets. Only surface measurements constrain the shape.
 // The unedited joint detections remain separate for pose review.
 function reference(front){
  const cx=front.points.ground[0],H=front.points.ground[1]-front.points.crown[1]
  const curves=front.curves??{},points={}
  for(const k of ['ground','crown','chin'])points[k]=front.points[k]
  const pick=(name,i)=>curves[name]?.enabled?curves[name].points.at(i):null
  const put=(k,p)=>{
   if(!p||p[2]<.09)return
   const [x,y,w]=p
   points['left'+k]=[x,y,w];points['right'+k]=[2*cx-x,y,w]
  }
  const between=(a,b,t=.5)=>{
   if(!a||!b)return null
   return [mix(a[0],b[0],t),mix(a[1],b[1],t),Math.min(a[2],b[2])]
  }
  const cap=pick(curves.Shoulder?'Shoulder':'Upper',0),fold=pick('Axilla',0)
  // The axillary edge is much farther from the centre in a T silhouette.
  // Use only the local cap for the lateral extent of the shoulder.
  if(cap&&fold&&cap[2]>.05)put('Shoulder',[cap[0],mix(cap[1],fold[1],.52),Math.max(cap[2],.35*fold[2])])
  put('Elbow',between(pick('Upper',-1),pick('Axilla',-1)))
  put('Wrist',between(pick('Forearm',-1),pick('Flexor',-1)))
  const hip=pick('Hip',-1),inner=pick('Adductor',0)
  if(hip)put('Hip',[mix(inner?.[2]>.05?inner[0]:cx,hip[0],.52),hip[1],hip[2]])
  const outer=pick('Thigh',-1)
  if(outer&&curves.Knee?.enabled){
   const near=sample(curves.Knee).sort((a,b)=>Math.abs(a[1]-outer[1])-Math.abs(b[1]-outer[1]))[0]
   put('Knee',between(outer,near))
  }
  put('Ankle',between(pick('Calf',-1),pick('Shin',-1)))
  // Axis estimates affect only the preview direction when an arc is missing.
  const direction={...front,points:{...front.points,...points}}
  const surface={...front,points}
  const capLine=curves.Shoulder??curves.Upper
  const shoulder=capLine?.enabled?capLine.points:[]
  const neck=curves.Neck?.enabled?curves.Neck.points:[]
  // Match the exposed arc separately from the shared collar endpoint.
  // Keep the inner arm and arm direction out of the shoulder width fit.
  const rim=shoulder.slice(0,curves.Shoulder?-1:Math.max(2,Math.ceil(shoulder.length*.5))).filter(q=>q[2]>=.2)
  const exposed=rim.length>=2||rim.some(q=>q[2]>=.25)
  const partial=exposed&&rim.length===1&&rim[0][2]<.5
  const separate=!!curves.Trapezius
  const slope=separate?(curves.Trapezius.enabled?curves.Trapezius.points.slice(1,-1):[]):neck.slice(Math.ceil(neck.length*.5),-1)
  const throat=neck.slice(0,separate?neck.length:Math.ceil(neck.length*.5)).filter(q=>q[2]>=.2&&q[0]>cx)
  // Older three-point columns ended at the trapezius junction. A user
  // can also draw a complete jaw-to-clavicle guide with just two points.
  const short=separate&&neck.length===3&&dist(neck.at(-1),curves.Trapezius.points[0])<1e-5
  const clavicle=separate&&!short?neck.at(-1):null
  const section=clavicle?throat.find(q=>q!==clavicle&&q[1]<=mix(neck[0][1],clavicle[1],.5)):
   separate?throat[0]:throat.sort((a,b)=>a[0]-b[0])[0]
  // A reviewed point in the lower column controls the taper. A covered
  // neck retains a gentler preset taper without borrowing the outer arc.
  let narrowing=clavicle ? .075 : .05
  if(clavicle&&section){
   const lower=throat.at(-1)
   if(lower!==section&&lower[1]>section[1]){
    const t=clamp((lower[1]-section[1])/Math.max(1,clavicle[1]-section[1]))
    if(t>.22)narrowing=(section[0]-lower[0])/((section[0]-cx)*t)
   }
  }
  const taper=clamp(.62+3*narrowing,.62,1)
  const bounds=[['Hip',-1,4],['Rib',-1,488],['Thigh',-1,44]]
  function residual(form,camera){
   const {at}=form,{scale,translation:[,ty]}=camera
   const span=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
   const mid=(i,j)=>at(i).map((v,k)=>(v+at(j)[k])/2)
   const out=[]
   for(const [name,i,id] of bounds){
    const q=pick(name,i)
    if(q?.[2]>.05)out.push((ty-scale*at(id)[1]-q[1])*Math.sqrt(q[2])/H)
   }
   const {leftShoulder:cap,leftElbow:elbow,leftWrist:wrist,leftKnee:knee}=points
   const root=mid(573,578),end=mid(626,630)
   // Project the shoulder surface and the clavicle slope in the same
   // image as the chin. Measure signed normal errors, not pivot spacing.
   const arc=[1272,1279,1284,1337,573,583].map(i=>[cx+scale*at(i)[0],ty-scale*at(i)[1]])
   function error([x,y,w],start,end){
    let best=Infinity,offset=0
    for(let i=start;i<end;i++){
     const [u,v]=arc[i],[a,b]=arc[i+1],dx=a-u,dy=b-v
     const l=dx*dx+dy*dy||1
     const t=clamp(((x-u)*dx+(y-v)*dy)/l)
     const e=Math.hypot(x-u-t*dx,y-v-t*dy)
     if(e<best){best=e;offset=((x-u)*dy-(y-v)*dx)/Math.sqrt(l)}
    }
    return offset*Math.sqrt(w)/H
   }
   if(exposed)for(const q of rim)out.push(error(q,1,5)*(partial?.35:1))
   // Match the drop below the jaw directly, so a change in overall
   // registration cannot compensate for a short or long visible neck.
   const shift=camera.points.chin[1]-front.points.chin[1]
   if(clavicle?.[2]>=.2)out.push(2*(ty-scale*at(1352)[1]-clavicle[1]-shift)*Math.sqrt(clavicle[2])/H)
   for(const [x,y,w] of slope){
    if(w>=.2)out.push(2.6*error([x,y+shift,w],0,4))
   }
   for(const [a,b,u,v] of [[cap,elbow,root,end],[elbow,wrist,end,mid(682,686)]]){
    if(a&&b)out.push((scale*span(u,v)-span(a,b))*Math.sqrt(Math.min(a[2],b[2]))/H)
   }
   if(knee)out.push((scale*mid(40,44)[0]-(knee[0]-cx))*Math.sqrt(knee[2])*.63/H)
   return out
  }
  return {direction,surface,residual,exposed,partial,section,taper}
 }
 // Visibility is per view. Keep the measured guides so a reviewer can restore them.
 const regions={
  neck:['Neck column',['Neck','Throat','Nape'],['neckWidth']],
  trapezius:['Trapezius slope',['Trapezius'],[]],
  shoulder:['Shoulder cap',['Shoulder'],[]],
  upperArm:['Upper arm',['Upper','Axilla'],['upperArmWidth']],
  forearm:['Forearm and wrist',['Forearm','Flexor'],['forearmWidth','wristWidth']],
  hand:['Hand',[],['hand']],
  rib:['Rib cage and waist',['Rib','Thorax','Back','Abdomen'],['rib','waist']],
  bust:['Bust',['Bust','Chest','Underbust'],['breast','chestRelief']],
  hip:['Hip and seat',['Hip','Seat'],['pelvis']],
  thigh:['Thigh and knee',['Thigh','Adductor','Knee','Quad','Hamstring','Kneecap','Popliteal'],['thighWidth','kneeWidth']],
  calf:['Calf and ankle',['Calf','Shin','FrontShin','RearCalf'],['shinWidth','ankleWidth']],
  foot:['Foot',[],['foot']]
 }
 const available=view=>Object.keys(regions).filter(k=>view!=='side'||['neck','rib','bust','hip','thigh','calf','foot'].includes(k))
 function coverage(list,view){
  if(!Array.isArray(list)||list.some(k=>!available(view).includes(k)))throw Error('Check covered body regions.')
  return [...new Set(list)]
 }
 function hidden(obs,name){
  return obs.covered?.some(k=>regions[k][1].includes(name))
 }
 function filter(obs){
  for(const k of obs.covered??[]){
   const [,names,sections]=regions[k]
   for(const name of names)if(obs.curves?.[name])obs.curves[name].enabled=false
   for(const name of sections)delete obs.widths[name]
  }
  // A shared endpoint may still be a garment edge on the adjacent guide.
  for(const [a,b] of connections(obs.curves??{})){
   const u=obs.curves?.[a],v=obs.curves?.[b]
   if(!u||!v)continue
   if(hidden(obs,a))v.points[0][2]=0
   if(hidden(obs,b))u.points.at(-1)[2]=0
  }
  return obs
 }
 // Compare inward samples with the lower face palette. This is a conservative
 // cue for painted references, not a semantic clothing classifier.
 function detect(obs,view,image,mask){
  const {width,height,data}=image,{ground,chin,crown}=obs.points,H=ground[1]-chin[1]
  const pixel=(x,y)=>{
   const i=4*(Math.floor(y)*width+Math.floor(x))
   if(x<0||x>=width||y<0||y>=height||!mask.inside(x,y))return
   const r=data[i],g=data[i+1],b=data[i+2]
   return [(r+g+b)/3,r-g,g-b]
  }
  const palette=[]
  for(const x of [-.12,-.065,0,.065,.12])for(const t of [.09,.14,.19]){
   const q=pixel(chin[0]+x*(chin[1]-crown[1]),mix(chin[1],crown[1],t))
   if(q)palette.push(q)
  }
  const mid=j=>palette.map(p=>p[j]).sort((a,b)=>a-b)[Math.floor(palette.length/2)]
  const ref=[mid(0),mid(1),mid(2)],side=view==='side'
  const similar=q=>q&&Math.abs(q[0]-ref[0])<77&&Math.hypot(q[1]-ref[1],q[2]-ref[2])<32
  return available(view).filter(key=>{
   const [,names,widths]=regions[key]
   if(widths.some(k=>obs.widths[k]?.[1]===1))return false
   let tested=0,matched=0,edited=0
   for(const name of names){
    const c=obs.curves?.[name]
    if(!c?.enabled)continue
    const path=sample(c,3)
    const reverse=reversed.has(name)
    for(let i=1;i<path.length-1;i++){
     const [x,y,w]=path[i]
     if(w>.85)edited++
     if(w<.16)continue
     const [dx,dy]=unit(path[i+1][0]-path[i-1][0],path[i+1][1]-path[i-1][1])
     const dir=(reverse?-1:1)*(side?obs.direction:1)
     let hit=false
     for(const s of side?[1]:[1,-1])for(const f of [.006,.012]){
      const u=x-f*H*dir*dy,v=y+f*H*dir*dx
      if(similar(pixel(ground[0]+s*(u-ground[0]),v)))hit=true
     }
     tested++;if(hit)matched++
    }
   }
   if(edited>=2)return false
   if(!names.length){
    if(key==='hand'){
     const wrist=obs.points.leftWrist,elbow=obs.points.leftElbow
     if(!wrist||!elbow)return !obs.widths.hand
     const [dx,dy]=unit(wrist[0]-elbow[0],wrist[1]-elbow[1])
     return ![.022,.04,.055].some(f=>similar(pixel(wrist[0]+dx*f*H,wrist[1]+dy*f*H)))
    }
    const ankle=obs.points.leftAnkle??obs.points.ankle
    return !ankle||![.35,.6,.8].some(t=>similar(pixel(ankle[0],mix(ankle[1],ground[1],t))))
   }
   if(key==='neck'&&tested>=2&&matched>=2&&obs.curves?.Neck?.points.some(q=>q[2]>=.24))return false
   if(key==='trapezius'&&!obs.curves?.Trapezius||key==='shoulder'&&!obs.curves?.Shoulder)return false
   if(key==='shoulder'&&tested>=2&&matched>=2)return false
   return tested<3||palette.length>=5&&matched/tested<.38
  })
 }
 return {regions,available,coverage,filter,hidden,detect,reference,keys,clean,move,sample,at,trace,validate,refinement,bustEdit,headDepth,warp,measure}
}
if(typeof module!=='undefined')module.exports=BodyCurves
