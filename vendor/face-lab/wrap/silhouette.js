// Single standing figure on a flat or transparent background.
// Pixel coordinates are in the source image. No image is retained in a fit.
function StandingImage(){
 const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
 const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
 const mix=(a,b,t)=>a+(b-a)*t
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 const sides=['right','left']
 function segment({width:w,height:h,data}){
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||Math.min(w,h)<32||w*h>24e6||data?.length!==w*h*4)
   throw Error('Use a single image between 32 pixels per side and 24 megapixels.')
  const border=[]
  for(let x=0;x<w;x++)border.push(x,x+(h-1)*w)
  for(let y=1;y<h-1;y++)border.push(y*w,y*w+w-1)
  const bg=[0,1,2,3].map(k=>median(border.map(i=>data[4*i+k])))
  const transparent=bg[3]<100
  const mask=new Uint8Array(w*h),queue=new Int32Array(w*h)
  const contrast=i=>Math.max(Math.abs(data[i*4]-bg[0]),Math.abs(data[i*4+1]-bg[1]),Math.abs(data[i*4+2]-bg[2]))
  const threshold=clamp(5+3*median(border.map(contrast)),9,36)
  let edge=0
  for(let i=0,j=0;i<mask.length;i++,j+=4){
   const a=data[j+3]
   if(a>56&&(transparent||contrast(i)>threshold))mask[i]=1
  }
  // A near-white garment or bright limb still has an outline. Flood the
  // flat exterior and recover its enclosed highlights. Respect alpha holes.
  if(!transparent){
   let tail=0
   const visit=i=>{if(!mask[i]){mask[i]=2;queue[tail++]=i}}
   for(const i of border)visit(i)
   for(let i=0;i<tail;i++){
    const j=queue[i],x=j%w
    if(x>0)visit(j-1)
    if(x+1<w)visit(j+1)
    if(j>=w)visit(j-w)
    if(j+w<mask.length)visit(j+w)
   }
   for(let i=0;i<mask.length;i++)mask[i]=mask[i]!==2&&data[i*4+3]>56?1:0
  }
  for(const i of border)edge+=mask[i]
  // Keep a connected component. Ignore isolated type, halos and captions.
  let best=null,runner=0
  for(let i=0;i<mask.length;i++){
   if(mask[i]!==1)continue
   let lo=w,hi=0,tail=1,ymax=0
   queue[0]=i;mask[i]=2
   for(let k=0;k<tail;k++){
    const j=queue[k],x=j%w,y=(j/w)|0
    lo=Math.min(lo,x);hi=Math.max(hi,x);ymax=Math.max(ymax,y)
    for(let dy=-1;dy<=1;dy++)for(let dx=x? -1:0;dx<=(x+1<w?1:0);dx++){
     const n=j+dy*w+dx
     if(mask[n]===1){queue[tail++]=n;mask[n]=2}
    }
   }
   const ymin=(i/w)|0,score=(ymax-ymin)*Math.sqrt(tail)
   if(!best||score>best.score){
    runner=best?.score||0
    best={score,ids:queue.slice(0,tail),box:[lo,ymin,hi,ymax]}
   }else runner=Math.max(runner,score)
  }
  if(!best||best.ids.length<80||best.box[3]-best.box[1]<30)throw Error('No full-length foreground found. Use a plain background.')
  if(best.ids.length>.93*w*h||edge/border.length>.69)throw Error('Background is unclear. Crop a single figure on a plain background.')
  if(runner>.56*best.score)throw Error('Several figures detected. Crop each view before fitting.')
  mask.fill(0)
  for(const i of best.ids)mask[i]=1
  const inside=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&mask[Math.floor(y)*w+Math.floor(x)]===1
  const lines=new Map()
  function row(y){
   const j=clamp(Math.round(y),0,h-1)
   if(!lines.has(j)){
    const runs=[]
    for(let x=best.box[0];x<=best.box[2];x++)if(mask[j*w+x]){
     const start=x
     while(x<best.box[2]&&mask[j*w+x+1])x++
     runs.push({x:(start+x+1)/2,w:x-start+1,l:start,r:x+1})
    }
    lines.set(j,runs)
   }
   return lines.get(j)
  }
  // A strand can enclose a small background gap beside a bare neck.
  // Keep the filled mask for all other sections, including light clothes.
  const ink=(x,y)=>inside(x,y)&&(transparent||contrast(Math.floor(y)*w+Math.floor(x))>threshold)
  return {box:best.box,row,inside,ink,mask,edgeFraction:edge/border.length}
 }
 // A relaxed hand is a useful length cue in either standing layout.
 // Reject closed hands, foreshortened fingers and inconsistent pairs.
 // No finger orientation is transferred to the fitted armature.
 function handSpan(points,hands){
  if(!hands)return
  const H=points.ground[1]-points.crown[1],spans=[]
  for(const side of sides){
   const w=points[side+'Wrist'],e=points[side+'Elbow']
   if(!w||w[2]<.32||!e||e[2]<.25)continue
   const samples=[]
   for(const finger of ['Index','Middle','Ring']){
    const chain=[w,...[0,1,2,3].map(i=>hands[side+finger+i])]
    if(!chain.every(p=>p&&p[2]>=.32))continue
    const end=chain[4],span=distance(w,end),base=distance(w,chain[1])
    const total=chain.slice(1).reduce((s,p,i)=>s+distance(p,chain[i]),0)
    const aligned=(w[0]-e[0])*(end[0]-w[0])+(w[1]-e[1])*(end[1]-w[1])
    if(span<.042*H||span>.16*H||base<.34*span||base>.82*span||span<.92*total||
       aligned<.60*span*distance(e,w))continue
    samples.push(span)
   }
   if(samples.length>=2&&Math.min(...samples)>.76*Math.max(...samples))
    spans.push(Math.max(...samples))
  }
  if(!spans.length||Math.min(...spans)<.78*Math.max(...spans))return
  return [spans.reduce((a,b)=>a+b)/spans.length,spans.length===2?.59:.34]
 }
 function observe(image,view='front'){
  const {width,height,hints={}}=image
  const {box,row,inside,edgeFraction}=segment(image)
  const [xmin,top,xmax,bottom]=box,H=bottom-top+1,W=xmax-xmin+1
  const points={},widths={},warnings=[]
  const side=view==='side'
  const put=(key,x,y,w)=>{points[key]=[x,y,w]}
  const locate=(r,x)=>r.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0]
  const centre=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2]
  const usable=(k,lo=.24)=>hints[k]?.[2]>=lo
  const pair=(k,lo)=>usable('left'+k,lo)&&usable('right'+k,lo)
  const middle=k=>centre(hints['left'+k],hints['right'+k])
  const span=k=>distance(hints['left'+k],hints['right'+k])
  const big=y=>row(y).filter(r=>r.w>Math.max(1,H*.008)).sort((a,b)=>b.w-a.w)
  const headSeed=median([.06,.08,.10,.12,.14].map(t=>big(top+H*t)[0]?.x??(xmin+xmax)/2))
  const torso=pair('Shoulder',.17)&&pair('Hip',.15)
  // Compact characters can have less than 42% of their visible height
  // below the shoulders. Keep a coherent chain instead of replacing
  // the wrists with the outline of a cape, hair or a head ornament.
  const compact=!side&&torso&&pair('Eye',.12)&&pair('Shoulder',.32)&&pair('Hip',.24)&&
   pair('Ankle',.28)&&span('Eye')>.073*H&&middle('Eye')[1]>top+.247*H&&
   middle('Eye')[1]<middle('Shoulder')[1]&&span('Eye')>.25*span('Shoulder')&&
   sides.every(s=>hints[s+'Hip'][1]-hints[s+'Shoulder'][1]>.055*H&&
    hints[s+'Ankle'][1]-hints[s+'Hip'][1]>.085*H)
  const full=torso&&pair('Ankle',.12)&&middle('Ankle')[1]-middle('Shoulder')[1]>(compact?.22:.42)*H
  const partialLegs=!full&&torso&&pair('Knee',.3)&&middle('Knee')[1]-middle('Shoulder')[1]>.34*H
  const paired=full||partialLegs
  const guided=paired&&(side||span('Shoulder')>.045*H)
  const near=side&&hints.leftShoulder?.[2]>hints.rightShoulder?.[2]?'left':'right'
  const earX=hints[near+'Ear']?.[0]??(paired?middle('Shoulder')[0]:headSeed)
  const direction=side?(image.direction??((hints.nose?.[0]??earX)<earX?-1:1)):1
  const eyes=pair('Eye',.1)?middle('Eye'):null
  const wideSkull=[.25,.35,.45].every(t=>big(top+t*H)[0]?.w>.4*H)
  // On sprites the eyes can span the width of a human torso. A pose
  // network may still return reliable limb joints. Keep those joints,
  // but use a separate head prior when the face is this large.
  const sprite=!side&&eyes&&span('Eye')>.073*H&&eyes[1]>top+.247*H&&
   (!guided||eyes[1]<middle('Shoulder')[1]&&span('Eye')>.25*span('Shoulder'))
  const largeHead=sprite||!side&&!guided&&eyes&&(span('Eye')>.096*H||wideSkull)&&eyes[1]>top+.285*H
  const broad=guided&&!side&&span('Shoulder')>.264*H&&span('Hip')>.145*H
  if(edgeFraction>.1)warnings.push('The figure touches the frame. Check the crown, hands and soles.')
  // Look for a narrow neck between a rounded head and a widening shoulder.
  // Score the drop relative to the head width so SD proportions remain valid.
  let best=-Infinity,neckY=top+H*.148,axis=headSeed
  for(let j=7;j<=71;j+=.5){
   const y=top+H*.01*j,dy=y-top
   const band=big(y),neck=locate(band,headSeed)
   if(!neck)continue
   const skull=locate(big(y-.52*dy),neck.x),base=locate(big(y+Math.min(.04*H,dy*.26)),neck.x)
   if(!skull||!base)continue
   const ratio=dy/H
   // An accessory below the torso can have a sharper local minimum than
   // the neck. Require a broad, continuous cranium for compact proportions.
   if(ratio>.235&&(![.27,.37,.54,.7].every(t=>big(top+t*dy).some(r=>r.w>.56*dy&&Math.abs(r.x-neck.x)<dy*.35))||neck.w>.48*dy))continue
   const score=(skull.w-neck.w)/dy+.55*Math.min(.75,(base.w-neck.w)/dy)
    -.85*Math.abs(skull.w/dy-(side?.88:.72))-Math.abs(neck.x-headSeed)/dy-.12*j/70
    -Math.max(0,.11-ratio)*8
   if(score>best){best=score;neckY=y;axis=skull.x}
  }
  let crown=top,chin=neckY-((neckY-top)/H>.33?.016:.008)*H,faceX=axis,ground=bottom
  if(guided&&eyes||largeHead){
   const [ex,ey]=eyes
   let size
   if(sprite&&guided){
    const shoulders=middle('Shoulder')
    const radius=compact?clamp(median([span('Eye')/.30,span('Shoulder')/.34,(shoulders[1]-ey)/.35]),.29*H,.58*H):
     clamp(span('Eye')*4.5,.31*H,.56*H)
    chin=Math.min(shoulders[1]-.025*H,ey+(compact?.25:.225)*radius)
    crown=Math.max(top,chin-radius)
    if(full)ground=Math.min(bottom,Math.max(hints.leftAnkle[1],hints.rightAnkle[1])+.056*H)
   }else if(largeHead){
    size=clamp(span('Eye')/.34,.48*H,.68*H)
    if(pair('Ear',.1))size=clamp(span('Ear')/.72,.46*H,.69*H)
    if(wideSkull&&span('Eye')<.1*H)size=.52*H
    if(sprite&&span('Eye')<.16*H)size=clamp(3.25*span('Eye'),.32*H,.53*H)
    crown=Math.max(top,ey-.70*size)
    chin=ey+.26*size
   }else{
    const shoulders=middle('Shoulder'),ankles=full?middle('Ankle'):[0,bottom-.058*H]
    const height=ankles[1]-ey
    const ear=pair('Ear',.15)?span('Ear')/.65:height*.181
    const neckEstimate=(shoulders[1]-ey)/.74
    const base=height*.18
    const anchor=median([ear,neckEstimate,base])
    size=clamp(side?.62*(shoulders[1]-ey)/.75+.38*base:
     .20*clamp(ear,.75*anchor,1.32*anchor)+.45*neckEstimate+.35*anchor,height*.13,height*.35)
    crown=Math.max(top,ey-size*.57);chin=Math.min(shoulders[1]-size*.1,ey+.43*size)
    if(broad&&pair('Ear',.25)&&neckEstimate<.115*H){
     const centre=middle('Ear')
     size=clamp(span('Ear')/.86,.125*H,.25*H)
     crown=Math.max(top,centre[1]-.56*size)
     chin=centre[1]+.44*size
     warnings.push('The head overlaps the shoulders. Confirm its size and the shoulder pivots.')
    }
    if(full)ground=Math.min(bottom,Math.max(hints.leftAnkle[1],hints.rightAnkle[1])+.061*height)
   }
   faceX=side?earX+direction*.085*size:ex
   if(broad&&!sprite&&pair('Ear',.25))faceX=middle('Ear')[0]
  }else if(eyes&&!side&&usable('nose')&&eyelineNearTop()){
   const size=clamp(pair('Ear',.12)?span('Ear')/.62:.158*H,.118*H,.21*H)
   faceX=eyes[0];crown=Math.max(top,eyes[1]-.56*size);chin=eyes[1]+.44*size
   warnings.push('Partial face guidance. Check the projected pose manually.')
  }else if(best<.15){
   const wide=[.16,.25,.33].every(t=>big(top+t*H)[0]?.w/H>.37)
   axis=wide?big(top+.33*H)[0].x:headSeed;faceX=axis
   chin=top+H*(wide?.55:.16)
   warnings.push('Neck obscured. Verify the head size before solving.')
  }
  function eyelineNearTop(){return eyes[1]-top<.26*H}
  if(!guided&&!side){
   warnings.push('Silhouette landmarks are estimates. Verify occluded joints.')
   // On a bare silhouette the jaw disappears behind the throat before
   // the projected chin tip. Estimate that short overlap from neck width.
   if(!eyes&&best>.29&&chin-top<.3*H){
    let narrow
    const section=y=>locate(big(y),faceX)
    for(let y=Math.round(chin-.018*H);y<=chin+.019*H;y++){
     const p=section(y)
     if(p&&Math.abs(p.x-faceX)<.012*H&&(!narrow||p.w<narrow.w))narrow={w:p.w,y}
    }
    if(narrow&&narrow.w>.016*H&&narrow.w<.065*H){
     const {y,w}=narrow,above=section(y-.009*H),below=section(y+.009*H)
     if(above?.w>w*1.32&&below?.w>=w&&below.w<1.23*w)chin=y+.16*w
    }
   }
  }
  if(largeHead)warnings.push('Large head detected. The short limb locations need review.')
  if(ground-chin<.19*H||chin-crown<.05*H)throw Error('Could not identify a standing head and body.')
  const L=ground-chin,sd=(chin-crown)/(ground-crown)>.33
  put('crown',faceX,crown,guided?.68:best>.29?.91:.56)
  put('chin',side&&guided&&eyes?eyes[0]:faceX,chin,guided?.73:best>.29?.81:.47)
  if(guided){
   for(const s of sides)for(const name of ['Shoulder','Elbow','Wrist','Hip','Knee','Ankle']){
    const key=s+name
    if(side&&s!==near)continue
    if(!usable(key,.19))continue
    const [x,y,c]=hints[key]
    put(key,x,y,clamp(c,.24,.95))
   }
   if(partialLegs){
    for(const s of sides){
     const knee=points[s+'Knee'],hip=points[s+'Hip']
     if(!knee||!hip)continue
     if(knee[1]>ground-.11*L){
      put(s+'Knee',mix(hip[0],knee[0],.62),mix(hip[1],ground,.43),.36)
     }
     put(s+'Ankle',knee[0],ground-.075*L,.32)
    }
    warnings.push('Missing ankle detections. Confirm knee and foot positions.')
   }
  }
  // Find where a continuous trunk separates into two legs. Do not use
  // the midpoint of one leg as the pelvis when the centre row has a gap.
  function pelvisLine(){
   for(let i=29;i<=54;i++){
    const y=chin+i*.01*L
    const split=y=>{
     const a=big(y).filter(r=>Math.abs(r.x-axis)<.17*L&&r.w>.038*L)
     const left=a.find(r=>r.r<=axis+.012*L),right=a.find(r=>r.l>=axis-.012*L)
     if(!left||!right||left===right||right.l-left.r>.078*L)return
     return {x:(left.x+right.x)/2,span:right.x-left.x}
    }
    const line=split(y)
    if(line&&split(y+.04*L)&&split(y+.095*L))return {...line,y:y-.018*L}
   }
  }
  const hipLine=!guided&&!side&&!largeHead&&pelvisLine()
  const hipY=guided?middle('Hip')[1]:hipLine?.y??chin+.415*L
  const shY=guided?middle('Shoulder')[1]:chin+(hipY-chin)*(sd?.22:.208)
  const ankleY=guided&&full?middle('Ankle')[1]:ground-(sd?.085:.061)*L
  const trunk=big(hipY).find(run=>axis>=run.l&&axis<run.r&&run.w<.36*L)
  function compactFeet(){
   // Props can be larger than the trunk. Prefer a close pair of short
   // runs near the head axis and the last supported rows. Treat a
   // single merged boot line as weak evidence, never as a second leg.
   let best=Infinity,centre,merged
   const target=mix(faceX,(xmin+xmax)/2,.67)
   for(let y=bottom-1;y>=ankleY-.06*L;y--){
    const local=big(y).filter(r=>Math.abs(r.x-faceX)<.55*L)
    if(merged===undefined)merged=local.find(r=>r.w>.32*L&&r.w<.61*L&&Math.abs(r.x-target)<.18*L)?.x
    const runs=local.filter(r=>r.w>.04*L&&r.w<.31*L)
    for(const a of runs)for(const b of runs){
     if(b.x-a.x<.13*L||b.x-a.x>.56*L)continue
     const x=(a.x+b.x)/2,cost=(bottom-y)*1.4+Math.abs(x-target)+Math.abs(a.w-b.w)
     if(Math.abs(x-target)>.2*L)continue
     if(cost<best){best=cost;centre=x}
    }
   }
   return centre??merged??target
  }
  const footCentre=largeHead?compactFeet():null
  const hipX=guided?middle('Hip')[0]:footCentre??hipLine?.x??trunk?.x??axis
  const shoulderX=guided?middle('Shoulder')[0]:largeHead?mix(faceX,hipX,.45):axis
  const upper=big(shY-.008*L).find(r=>r.l<=axis&&r.r>=axis)
  const shoulderSpan=guided?(side?.202*L:span('Shoulder')):largeHead?.35*L:clamp((upper?.w||.24*L)*.81,.145*L,sd?.44*L:.25*L)
  // A detector may put both knees on the same visible shin. Accept a
  // replacement only if a second narrow contour persists below that row.
  if(guided&&full&&!side&&!sd&&pair('Knee',.13)&&span('Knee')<.055*L&&span('Ankle')<.095*L){
   const strong=hints.leftAnkle[2]>hints.rightAnkle[2]?'left':'right'
   const weak=strong==='left'?'right':'left',sign=weak==='left'?1:-1
   const knee=hints[strong+'Knee'],y0=hints[weak+'Knee'][1]
   const narrow=y=>big(y).filter(r=>r.w>.018*L&&r.w<.104*L)
   const candidates=narrow(y0).filter(r=>sign*(r.x-knee[0])>.065*L&&Math.abs(r.x-hipX)<.32*L)
   if(candidates.length===1&&narrow(y0).some(r=>Math.abs(r.x-knee[0])<.05*L)){
    const track=[{x:candidates[0].x,y:y0}]
    for(let y=y0+.012*L;y<=ground+.02*L;y+=.012*L){
     const x=track.at(-1).x,r=locate(narrow(y),x)
     if(!r||Math.abs(x-r.x)>.037*L)break
     track.push({x:r.x,y})
    }
    if(track.length>=14){
     const foot=track[Math.max(8,track.length-7)]
     put(weak+'Knee',track[0].x,y0,.56)
     put(weak+'Ankle',foot.x,foot.y,.46)
     warnings.push('Overlapping detections. Check the second lower-leg contour.')
    }
   }
  }
  if(!side&&!guided){
   for(const [i,s] of sides.entries()){
    const sign=i?1:-1,sx=shoulderX+sign*shoulderSpan*.5
    put(s+'Shoulder',sx,shY,.45)
    const half=hipLine?clamp(hipLine.span/(2*L),.041,sd?.135:.093):sd?.105:.066
    put(s+'Hip',hipX+sign*half*L,hipY,.35)
    for(const [joint,y] of [['Knee',mix(hipY,ankleY,.5)],['Ankle',ankleY]]){
     const runs=big(y).filter(r=>sign*(r.x-hipX)>L*.015&&r.w<L*(sd?.27:.18)&&Math.abs(r.x-hipX)<L*(largeHead?.215:sd?.235:.36))
     const run=locate(runs,hipX+sign*half*L)
     put(s+joint,run?.x??hipX+sign*half*L,y,run?.w?.56:.15)
    }
    let tip=null
    const end=hipY+.15*L
    for(let y=shY-.065*L;y<end;y+=Math.max(1,L/300)){
     const arm=big(y).filter(r=>(r.x-sx)*sign>.013*L&&(r.x-hipX)*sign>(sd?.16:.102)*L&&r.w<.15*L).sort((a,b)=>sign*(b.x-a.x))[0]
     if(!arm)continue
     const d=Math.hypot(arm.x-sx,y-shY)
     if(d<L*.55&&(!tip||d>tip.d))tip={x:arm.x,y,d}
    }
    // When a horizontal arm merges with the torso, look for the outer tip.
    const extent=sign>0?xmax:xmin
    if(!sd&&sign*(extent-sx)>.33*L&&sign*(extent-sx)<.51*L){
     const ys=[]
     for(let y=Math.floor(shY-.09*L);y<shY+.14*L;y++)if(inside(extent-sign*.025*L,y))ys.push(y)
     if(ys.length)tip={x:extent,y:median(ys),d:Math.abs(extent-sx)}
    }
    const found=tip&&tip.d>.26*L
    const tx=found?tip.x:sx+sign*.045*L,ty=found?tip.y:shY+.39*L
    for(const [key,t] of [['Elbow',sd?.32:.405],['Wrist',sd?.59:.745]])put(s+key,mix(sx,tx,t),mix(shY,ty,t),found?.47:.15)
   }
  }
  if(side){
   const base=locate(big(hipY),hipX)
   if(!guided){
    put('pelvis',base?.x??hipX,hipY,.28)
    put('ankle',locate(big(ankleY),hipX)?.x??hipX,ankleY,.29)
   }
   warnings.push('Profile depth can include hair, arms and clothing. Review the section widths.')
  }
  // A sole may include a heel. Use it for scale with lower weight.
  put('ground',hipX,ground,guided?.45:.86)
  const chestX=t=>mix(shoulderX,hipX,t)
  if(sd)warnings.push('SD proportions use a compact prior for occluded body sections.')
  for(const [name,t] of [['breast',.17],['rib',.35],['waist',.382],['pelvis',.955]]){
   const y=mix(shY,hipY,t),x=chestX(t),band=big(y)
   const run=locate(band,x)
   const separate=run&&band.some(q=>q.r<run.l)&&band.some(q=>q.l>run.r)
   const wideHips=guided&&!side&&name==='pelvis'&&span('Hip')>.76*shoulderSpan
   const broadChest=!side&&name==='breast'&&separate
   const high=wideHips?Math.max(1.52,2.13*span('Hip')/shoulderSpan):broadChest?1.87:1.5
   const bound=(side?1.1:high)*shoulderSpan
   // A merged jacket, prop or lock of hair can cover the entire trunk.
   // Measure the central run only when it is anatomically plausible.
   const limit={waist:.85,rib:.92,pelvis:high,breast:broadChest?high:1.27}[name]
   if(!run||Math.abs(run.x-x)>.22*shoulderSpan||run.w>Math.min(bound,limit*shoulderSpan)||run.w<.28*shoulderSpan||sd)continue
   widths[name]=[run.w,side?.32:separate||wideHips?.50:.18]
  }
  let hipEnvelope=false
  if(guided&&!sd&&hipY-shY>.16*L){
   // The pelvis measurement is the outer envelope, not the separation
   // of the hip joints. Follow it across the gap between the upper legs.
   const extent=ground-crown
   if(!side){
    const hips=span('Hip'),pairs=[]
    for(let i=100;i<=118;i++){
     const t=i/100,x=chestX(t),runs=big(mix(shY,hipY,t))
     const a=runs.find(q=>q.l<=x-hips*.5&&q.r>=x-hips*.5)
     const b=runs.find(q=>q.l<=x+hips*.5&&q.r>=x+hips*.5)
     if(!a||!b||a===b||b.l-a.r>.16*hips||Math.abs(b.r+a.l-2*x)>.035*extent)continue
     const w=b.r-a.l
     if(w>1.52*hips&&w<2.65*hips&&w<.68*extent)pairs.push(w)
    }
    // Require two visible legs with stable outside edges. A continuous
    // skirt or a detached prop must not become a leg measurement.
    hipEnvelope=pairs.length>=5&&Math.max(...pairs)-Math.min(...pairs)<.035*extent
    if(hipEnvelope)widths.pelvis=[median(pairs),.54]
   }else{
    // In profile the arc can sit far behind the joint axis. Only admit
    // broad spans on a continuous, rounded return into the upper thigh.
    const arc=[]
    for(let i=64;i<=124;i+=2){
     const t=i/100,x=chestX(t)
     const q=big(mix(shY,hipY,t)).find(r=>r.l<=x&&r.r>=x)
     if(!q)break
     const back=direction*(x-(direction===1?q.l:q.r))
     if(back>.28*extent||back<.014*extent)break
     if(i>=90&&i<=98&&(q.w-back>.13*extent||q.w-back<.018*extent))break
     if(arc.length&&Math.abs(back-arc.at(-1).back)>(i<=72?.032:.022)*extent)break
     arc.push({back,w:q.w})
    }
    if(arc.length===31){
     const rear=Math.max(...arc.map(a=>a.back))
     const band=arc.slice(13,18)
     const w=median(band.map(v=>v.w))
     const curved=rear-arc[0].back>.022*extent&&rear-arc[30].back>.006*extent&&
      band.every(r=>rear-r.back<.017*extent&&Math.abs(r.w-w)<.018*extent)
     if(curved&&w<.36*extent)widths.pelvis=[w,.56]
    }
   }
  }
  // A wide upper contour can hide the ribs. Track the centre run below
  // the armpits until it narrows. Never follow a jump onto both sleeves.
  if((guided||!Object.keys(hints).length)&&!side&&!sd&&shoulderSpan>.10*L&&hipY-shY>.19*L){
   const extent=ground-crown
   const arc=Array.from({length:131},(_,i)=>{
    const t=i/100,x=chestX(t),y=mix(shY,hipY,t),runs=big(y)
    const r=runs.find(q=>q.l<=x&&x<q.r)
    if(!r||Math.abs(r.x-x)>.026*extent||r.w>.54*extent)return null
    const split=runs.some(q=>q.r<r.l)&&runs.some(q=>q.l>r.r)
    return {w:r.w,split}
   })
   const stable=arc.map((a,i)=>{
    if(!a)return null
    const rows=arc.slice(Math.max(0,i-2),i+3).filter(v=>v&&Math.abs(v.w-a.w)<.018*extent)
    return rows.length>=3?median(rows.map(v=>v.w)):null
   })
   const peak=(a,b)=>stable.slice(a,b).reduce((m,w)=>Math.max(m,w||0),0)
   const bottom=peak(86,126)
   const open=['leftWrist','rightWrist'].every(k=>points[k]?.[2]>.2&&Math.abs(points[k][0]-hipX)>.135*extent)&&
    distance(points.leftWrist,points.rightWrist)>.352*extent
   const broadFrame=guided?shoulderSpan>.158*extent&&span('Hip')>.115*extent:
    shoulderSpan>.175*extent&&bottom>.33*extent&&bottom<.43*extent
   // With the arms clear, a prominent upper arc may be visible even
   // when the lower garment has no separate waist or hip contour.
   if(open){
    let best=0,at=0
    for(let i=12;i<64;i++){
     if(!stable[i]||!arc[i].split||stable[i]<=best)continue
     const band=arc.slice(i,i+9).filter(r=>r?.split&&r.w>.8*stable[i]&&r.w<1.08*stable[i])
     if(band.length<6)continue
     best=stable[i];at=i
    }
    if(best>1.24*shoulderSpan&&best>.163*extent&&best<.395*extent&&
       stable.slice(at+6,98).some(w=>w&&w<best*.87)){
     widths.breast=[best,.52]
     if(at>23){delete widths.rib;delete widths.waist}
    }
    // For a very broad pelvis the upper arc can meet the lower
    // outline with no visible waist. Accept only a sustained plateau
    // between two detached arms, before the outline widens again.
    if(guided&&!widths.breast&&widths.pelvis?.[0]>.32*extent){
     let top=0
     for(let i=21;i<=65;i++){
      const band=stable.slice(i-5,i+6)
      if(band.some((w,j)=>!w||!arc[i-5+j].split))continue
      const w=median(band)
      if(w<Math.max(1.24*shoulderSpan,.19*extent)||w>.37*extent)continue
      if(Math.max(...band)-Math.min(...band)<.011*extent)top=Math.max(top,w)
     }
     if(top&&widths.pelvis[0]>1.21*top){
      widths.breast=[top,.51]
      delete widths.rib
      delete widths.waist
      warnings.push('No visible waist. Verify the upper contour and supply rib and waist measurements separately.')
     }
    }
   }
   for(let i=36;i<90;i++){
    const valley=stable[i]
    if(!valley||valley<.065*extent||valley>.96*bottom||!stable[i+4]||!stable[i-4])continue
    if(stable[i+4]<valley||stable[i-4]<valley)continue
    let w=0,visible=0,steps=0
    for(let j=i-1;j>=Math.max(9,i-57);j--){
     if(!stable[j])break
     if(w&&stable[j]>w+.044*extent)break
     if(w&&stable[j]<w*.94)break
     if(arc[j].split)visible++
     if(w&&Math.abs(stable[j]-w)<.01*extent)steps++
     w=Math.max(w,stable[j])
    }
    const lowerWide=bottom>.269*extent&&bottom>1.26*shoulderSpan
    const isolated=open&&visible>=7&&steps>=3&&w>1.24*shoulderSpan
    const paired=broadFrame&&lowerWide&&steps>=6&&valley>.205*extent&&w>.30*extent&&i>58&&
     bottom>1.12*valley&&Math.abs(bottom-w)<.11*extent
    if(!(isolated||paired)||w<Math.max(1.10*valley,.165*extent))continue
    widths.breast=[w,.56]
    if(lowerWide&&bottom>1.07*valley&&!hipEnvelope)widths.pelvis=[bottom,.56]
    if(i>41){
     delete widths.rib
     delete widths.waist
     warnings.push('Broad outline. Check the outer spans. The rib cage and waist are concealed and need independent measurements.')
    }
    break
   }
  }
  if(side&&!sd){
   // Side-view shoulder and hip landmarks give a local trunk axis.
   // Compare the forward outline with itself to exclude hair behind the
   // back, and decouple the volume estimate from the rib cage.
   const edgeAt=t=>{
    const x=chestX(t),y=mix(shY,hipY,t)
    const run=big(y).find(q=>q.l<=x&&x<=q.r)
    if(!run)return
    const depth=direction*((direction===1?run.r:run.l)-x)
    if(depth>.024*L&&depth<.245*L)return depth
   }
   // The support at the waist may be hidden under a long arc. Locate
   // the return towards the trunk first. A row still on the arc cannot
   // be used as a depth reference, even if it is at waist height.
   const depth=Array.from({length:91},(_,i)=>edgeAt(i*.01))
   const upper=depth.slice(14,36).filter(Number.isFinite)
   const lower=depth.slice(41,54).filter(Number.isFinite)
   if(upper.length>=6){
    const large=median(upper.slice(-5))>.115*L
    let crest=upper.sort((a,b)=>b-a)[1],support=median(lower)
    let confidence=guided?.64:.26
    if(large){
     let peak=0,at=15
     for(let i=15;i<=72;i++){
      const band=depth.slice(i-2,i+3).filter(Number.isFinite)
      if(band.length<4)break
      const d=median(band)
      if(peak&&Math.abs(peak-d)>.036*L)break
      if(d>peak){peak=d;at=i}
     }
     crest=Math.max(crest,peak)
     support=undefined
     for(let i=Math.max(39,at+3);i<=76;i++){
      const band=depth.slice(i,i+6).filter(Number.isFinite)
      if(band.length<5||Math.max(...band)-Math.min(...band)>.01*L)continue
      const d=median(band)
      if(d>.108*L||d>.78*crest)continue
      support=d
      if(i>62)confidence*=.57
      break
     }
     // Use the forward extremum and upper back, even if the return is
     // occluded. Give this less weight than a measured relief or front arc.
     const backs=[]
     for(let i=10;i<18;i++){
      const t=i/100,x=chestX(t)
      const run=big(mix(shY,hipY,t)).find(q=>q.l<=x&&x<=q.r)
      if(run)backs.push(direction*(x-(direction===1?run.l:run.r)))
     }
     const back=median(backs)
     delete widths.breast
     if(backs.length>=6&&back>.01*L&&back<.082*L&&Math.max(...backs)-Math.min(...backs)<.017*L)
      widths.breast=[crest+back,support===undefined?.42:.14]
     delete widths.rib
     delete widths.waist
     if(!support)warnings.push('Profile return hidden. Check the depth against the upper back or provide an independent measurement.')
    }
    const rise=crest-support
    if((large||lower.length>=5)&&rise>0&&rise<.19*L){
     widths.chestRelief=[rise,confidence]
     if(!large&&widths.breast)widths.breast[1]=.07
     if(widths.rib)widths.rib[1]=.08
    }
   }
  }
  if(!sd&&!side){
   // Sample short bands perpendicular to the limb axes. A run that
   // leaks into a coat, the trunk or the other leg is usually off-centre
   // or changes abruptly along the band. Keep evidence and prior separate.
   const bands=[
    ['upperArmWidth','Shoulder','Elbow',.52,.048,.017,.084],
    ['forearmWidth','Elbow','Wrist',.39,.046,.014,.073],
    ['wristWidth','Elbow','Wrist',.94,.024,.010,.045],
    ['thighWidth','Hip','Knee',.55,.035,.025,.155],
    ['kneeWidth','Hip','Knee',.99,.023,.020,.104],
    ['shinWidth','Knee','Ankle',.42,.039,.022,.119],
    ['ankleWidth','Knee','Ankle',.88,.026,.012,.065]
   ]
   for(const [key,a,b,t,dt,lo,hi] of bands){
    const found=[]
    for(const s of sides){
     const q=points[s+a],p=points[s+b]
     if(!q||!p||Math.min(p[2],q[2])<.3)continue
     const d=distance(q,p)
     if(d<.06*L)continue
     const nx=(p[1]-q[1])/d,ny=-(p[0]-q[0])/d
     const samples=[]
     for(let j=-2;j<=2;j++){
      const u=t+dt*j,x=mix(q[0],p[0],u),y=mix(q[1],p[1],u)
      if(!inside(x,y))continue
      const edge=sign=>{
       let r=1
       while(r<hi*L&&inside(x+sign*r*nx,y+sign*r*ny))r++
       return r-.5
      }
      const l=edge(-1),r=edge(1),w=l+r
      if(w>=lo*L&&w<=hi*L&&Math.abs(l-r)<.48*w)samples.push(w)
     }
     if(samples.length<3)continue
     const w=median(samples)
     if(samples.at(-1)-samples[0]>Math.max(3,.26*w))continue
     found.push(w)
    }
    if(!found.length)continue
    const w=Math.min(...found),pair=found.length===2
    const reliable=pair&&Math.max(...found)<1.24*w
    const endpoint=key==='ankleWidth'||key==='wristWidth'
    if(endpoint&&!reliable)continue
    widths[key]=[reliable?.5*(found[0]+found[1]):w,reliable?(endpoint?.33:.43):.21]
   }
  }
  if(paired&&!guided){
   warnings.push('Left and right landmarks overlap. Review the view angle and hidden limbs.')
   for(const name of ['Shoulder','Hip','Knee','Ankle'])if(pair(name,.15)){
    const [x,y]=middle(name),radius=({Shoulder:.087,Hip:.058,Knee:.054,Ankle:.055})[name]*H
    for(let i=0;i<2;i++)put(sides[i]+name,x+(i?1:-1)*radius,y,.27)
   }
   for(const s of sides)for(const name of ['Elbow','Wrist'])delete points[s+name]
  }
  if(!side&&image.hands){
   const value=handSpan(points,image.hands)
   if(value)widths.hand=value
   else warnings.push('Check the wrist and middle fingertip. Hand size uses the starting estimate.')
  }
  return {width,height,points,widths,direction,warnings,method:guided&&full?'joints':largeHead?'head only':paired?'partial':'silhouette',box}
 }
 // Project the actual articulated surface in the observation's camera.
 // Use pixel centres for both masks. A prop or coat legitimately lowers
 // overlap, so this diagnostic never drives body volume.
 function compare(mesh,view,obs,camera,image,limit=640){
  const {width,height,direction=1}=obs
  if(!width||!height)return null
  const k=Math.min(1,limit/Math.max(width,height)),w=Math.ceil(width*k),h=Math.ceil(height*k)
  const [tx,ty]=camera.translation
  const screen=mesh.positions.map(([x,y,z])=>[(tx+camera.scale*(view==='front'?x:z*direction))*k,(ty-camera.scale*y)*k])
  const pixels=new Uint8Array(w*h)
  function triangle(a,b,c){
   const lo=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])-.5))
   const hi=Math.min(h,Math.ceil(Math.max(a[1],b[1],c[1])-.5))
   for(let y=lo;y<hi;y++){
    let left=w,right=0
    const p=y+.5
    for(let u=a,v=b,i=0;i<3;i++,u=v,v=i===1?c:a){
     if((u[1]<=p)===(v[1]<=p))continue
     const x=u[0]+(v[0]-u[0])*(p-u[1])/(v[1]-u[1])
     left=Math.min(left,x);right=Math.max(right,x)
    }
    const start=Math.max(0,Math.ceil(left-.5)),end=Math.min(w,Math.ceil(right-.5))
    if(end>start)pixels.fill(1,y*w+start,y*w+end)
   }
  }
  for(const face of mesh.f)for(let j=2;j<face.length;j++)triangle(screen[face[0]],screen[face[j-1]],screen[face[j]])
  const mask=image&&segment(image).mask
  let intersection=0,union=0,outline='',reference=''
  for(let y=0;y<h;y++){
   let a=-1,b=-1
   for(let x=0;x<=w;x++){
    const filled=x<w&&pixels[y*w+x]
    const source=x<w&&mask&&mask[Math.min(height-1,Math.floor((y+.5)/k))*width+Math.min(width-1,Math.floor((x+.5)/k))]
    if(filled&&source)intersection++
    if(filled||source)union++
    if(filled&&a<0)a=x
    if(!filled&&a>=0){outline+='M'+a+' '+y+'h'+(x-a)+'v1H'+a+'Z';a=-1}
    if(source&&b<0)b=x
    if(!source&&b>=0){reference+='M'+b+' '+y+'h'+(x-b)+'v1H'+b+'Z';b=-1}
   }
  }
  return {scale:k,outline,reference,iou:mask&&union?intersection/union:null}
 }
 // A portable overlay without source pixels, filenames or external resources.
 function overlay(obs,camera,masks){
  const {width,height,points}=obs
  if(!width||!height)return ''
  const unit=Math.max(width,height)/600
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" width="'+width+'" height="'+height+'">'
  if(masks){
   svg+='<g transform="scale('+1/masks.scale+')" shape-rendering="crispEdges">'
   svg+='<path fill="#486079" opacity=".14" d="'+masks.reference+'"/><path fill="#00a896" opacity=".27" d="'+masks.outline+'"/></g>'
  }
  const line=(a,b,c,w)=>'<path fill="none" stroke="'+c+'" stroke-width="'+unit*w+'" d="M'+a[0]+' '+a[1]+'L'+b[0]+' '+b[1]+'"/>'
  const dot=(p,c,r)=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+r*unit+'" stroke="white" stroke-width="'+unit+'" fill="'+c+'"/>'
  for(const side of sides)for(const [a,b] of [['Shoulder','Elbow'],['Elbow','Wrist'],['Shoulder','Hip'],['Hip','Knee'],['Knee','Ankle']])
   svg+=line(camera.points[side+a],camera.points[side+b],'#00695e',1.8)
  for(const [key,p] of Object.entries(points)){
   const q=camera.points[key]
   if(key!=='ground')svg+=line(p,q,'#d87c37',1.6)
   svg+=dot(p,'#d04426',4)
  }
  for(const p of Object.values(camera.points))svg+=dot(p,'#007c70',2.7)
  if(obs.curves){
   const curves=(typeof BodyCurves==='function'?BodyCurves:require('./curves.js'))()
   for(const [k,c] of Object.entries(obs.curves)){
    const front=curves.keys('front')[k],color=(front??curves.keys('side')[k])[1]
    if(!c.enabled)continue
    for(const d of front?[1,-1]:[1]){
     const samples=curves.sample(c).map(([x,y,w])=>[d===1?x:2*points.ground[0]-x,y,w])
     for(let i=1;i<samples.length;i++)svg+=line(samples[i-1],samples[i],color,samples[i][2]>.06?1.35:.45)
    }
   }
  }
  return svg+'</svg>'
 }
 return {observe,segment,compare,overlay,handSpan}
}
if(typeof module!=='undefined')module.exports=StandingImage
