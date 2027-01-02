// Plain v1 proportion jobs keep their original solver. A saved surface job
// carries topology, pose, contours or controls unique to the extended fitter.
function bodyMethod(input,classic,bodyFit){
 if(input.topology!==undefined||input.pose!==undefined||input.sidePose!==undefined||input.body?.contour!==undefined)return bodyFit
 return Object.keys(input.body??{}).some(k=>Object.hasOwn(bodyFit.defaults,k)&&!Object.hasOwn(classic.defaults,k))?bodyFit:classic
}
if(typeof module!=='undefined')module.exports=bodyMethod
