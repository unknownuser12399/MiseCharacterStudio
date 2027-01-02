// Static position-based relaxation of a closed unit shell. One proxy is
// reused by reflection. Only the sampled displacement field reaches the skin.
function SoftVolume(){
 const unitCount=258 // Three subdivisions of a closed octahedron.
 const unit=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
 let faces=[[0,2,4],[4,2,1],[1,2,5],[5,2,0],[0,4,3],[4,1,3],[1,5,3],[5,0,3]]
 const clamp=x=>Math.max(0,Math.min(1,x))
 const step=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
 for(let pass=0;pass<3;pass++){
  const mid=new Map()
  const half=(i,j)=>{
   const k=Math.min(i,j)*unitCount+Math.max(i,j)
   if(!mid.has(k)){
    const p=unit[i].map((v,k)=>v+unit[j][k]),len=Math.hypot(...p)
    mid.set(k,unit.push(p.map(v=>v/len))-1)
   }
   return mid.get(k)
  }
  faces=faces.flatMap(([a,b,c])=>{
   const d=half(a,b),e=half(b,c),f=half(c,a)
   return [[a,d,f],[b,e,d],[c,f,e],[d,e,f]]
  })
 }
 // Membrane edges resist stretch. Opposite vertices across each edge
 // form a second, softer set of springs to resist local folds.
 const springs=[],opposite=new Map()
 const spring=(i,j,stiffness)=>springs.push([i,j,Math.hypot(...unit[i].map((v,k)=>v-unit[j][k])),stiffness])
 for(const tri of faces)for(let k=0;k<3;k++){
  const i=tri[k],j=tri[(k+1)%3],other=tri[(k+2)%3],key=Math.min(i,j)*unitCount+Math.max(i,j)
  if(opposite.has(key)){
   spring(i,j,.228)
   spring(other,opposite.get(key),.053)
  }else opposite.set(key,other)
 }
 const n=unit.length
 // Six times the signed volume and its vertex gradients. Translation
 // invariance of a closed surface lets each corner use the same face normal.
 function volume(p,g){
  let value=0
  for(let i=0;i<n;i++)g[i].fill(0)
  for(const tri of faces){
   const a=p[tri[0]],b=p[tri[1]],c=p[tri[2]]
   const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2],x=c[0]-a[0],y=c[1]-a[1],z=c[2]-a[2]
   const nx=v*z-w*y,ny=w*x-u*z,nz=u*y-v*x
   value+=a[0]*nx+a[1]*ny+a[2]*nz
   for(const j of tri){g[j][0]+=nx;g[j][1]+=ny;g[j][2]+=nz}
  }
  return value
 }
 const target=volume(unit,unit.map(()=>[0,0,0]))
 // Support is a convex cap in normalized, ellipsoid-local space. Its
 // normal points out of the skeleton. The apex advances as load increases.
 function settle({load=.006,attach=.65,support}={}){
  const {normal:[nx,ny,nz],compression,curvature}=support||{normal:[0,0,1],compression:0,curvature:0}
  let footprint=0,residual=0
  const p=unit.map(v=>v.slice()),g=p.map(()=>[0,0,0])
  const mobility=unit.map(([x,y,z])=>1-step(.18,.68,attach*y-(1-attach)*z))
  function pressure(){
   const deficit=target-volume(p,g)
   let denom=0
   for(let i=0;i<n;i++){
    const q=g[i]
    denom+=mobility[i]*(q[0]*q[0]+q[1]*q[1]+q[2]*q[2])
   }
   const a=deficit/Math.max(denom,1e-10)
   for(let i=0;i<n;i++)for(let j=0;j<3;j++)p[i][j]+=a*mobility[i]*g[i][j]
  }
  for(let pass=0;pass<28;pass++){
   const advance=compression*step(0,13,pass)
   footprint=0;residual=0
   for(let i=0;i<n;i++){
    const q=p[i],base=unit[i],w=mobility[i]
    for(let k=0;k<3;k++)q[k]+=.032*(base[k]-q[k])*w
    q[1]-=load*w
    g[i].fill(0)
   }
   // Simultaneous edge constraints avoid a preferred sweep direction.
   for(let e=0;e<springs.length;e++){
    const [i,j,rest,k]=springs[e],a=p[i],b=p[j]
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]
    const delta=(1-rest/Math.max(1e-8,Math.sqrt(x*x+y*y+z*z)))*k
    g[i][0]+=x*delta;g[i][1]+=y*delta;g[i][2]+=z*delta
    g[j][0]-=x*delta;g[j][1]-=y*delta;g[j][2]-=z*delta
   }
   for(let i=0;i<n;i++){
    const q=p[i],w=mobility[i]
    for(let k=0;k<3;k++)q[k]+=g[i][k]*w
    if(support&&w>0){
     const h=nx*q[0]+ny*q[1]+nz*q[2]
     const tx=q[0]-nx*h,ty=q[1]-ny*h,tz=q[2]-nz*h
     const r2=tx*tx+ty*ty+tz*tz
     const overlap=advance-1-h-curvature*r2
     if(overlap>0){
      footprint++
      residual=Math.max(residual,overlap)
      const force=w*.68*Math.min(.14,overlap)/(1+4*curvature*curvature*r2)
      // Resolve penetration in the local surface normal. The tangential
      // component lets tissue slide out across the cap as it is loaded.
      const flow=force*(2*curvature+.46)
      q[0]+=nx*force+tx*flow
      q[1]+=ny*force+ty*flow
      q[2]+=nz*force+tz*flow
     }
    }
    if(q[0]<-.988)q[0]+=.58*(-.988-q[0])*w
   }
   pressure()
  }
  pressure()
  // Interpolate the radial displacement with a C2 kernel. The proxy's
  // tessellation must not be visible in the retopologized surface.
  const samples=p.map(([x,y,z])=>{
   const r=Math.hypot(x,y,z)
   return [x/r,y/r,z/r,r-1]
  })
  function radius(a,b,c){
   const len=Math.hypot(a,b,c)
   if(len<1e-9)return 1
   a/=len;b/=len;c/=len
   let total=0,offset=0
   for(let i=0;i<n;i++){
    const q=samples[i],k=q[0]*a+q[1]*b+q[2]*c-.89
    if(k<=0)continue
    const w=k*k*k
    total+=w
    offset+=w*q[3]
   }
   return 1+offset/Math.max(1e-12,total)
  }
  const stats={particles:n,volumeRatio:volume(p,g)/target,descent:-p[3][1]-1,
   loadedParticles:footprint,compression,residual}
  return {radius,stats}
 }
 return settle
}
if(typeof module!=='undefined')module.exports=SoftVolume
