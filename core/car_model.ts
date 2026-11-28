// Lightweight real 3D geometry, projected into an SVG for Scripting compatibility.
// Not Tesla proprietary geometry. x=left/right, y=height, z=front/rear.
import { ClosureState as C } from "./proto_consts"
import type { CarParts } from "./car_diagram"
type V=[number,number,number]
type Face={v:V[];fill:string;line?:string}
const rad=Math.PI/180
const opened=(v:number|undefined)=>v===C.OPEN||v===C.AJAR||v===C.OPENING
const moving=(v:number|undefined)=>opened(v)||v===C.CLOSING
export function carModelSvg(cs:CarParts,light:boolean,yaw=32):string {
 const faces:Face[]=[]
 const paint=light?["#EDF1F4","#CED6DE","#AAB6C2","#8794A4"]:["#DAE1E8","#B3BEC9","#8D9BAA","#667584"]
 const glass=["#46586A","#263443","#354759","#192633"]
 const add=(v:V[],fill:string,line?:string)=>faces.push({v,fill,line})
 const alert=(key:string)=>moving(cs[key])?"#E88B35":undefined
 const rings=[[-2.32,.70,.53,.77],[-2.16,.89,.60,.88],[-1.42,.97,.72,1.01],[-.78,.98,.74,1.03],[.10,.98,.74,1.02],[.90,.98,.73,1.00],[1.50,.96,.69,.98],[2.10,.85,.58,.87],[2.30,.66,.49,.76]]
 // lower shoulder / upper body cross-sections
 const ring=(r:number[]):V[]=>{const [z,w,b,t]=r;return [[-w*.88,b-.30,z],[-w,b,z],[-w*.92,t,z],[-w*.72,t+.045,z],[w*.72,t+.045,z],[w*.92,t,z],[w,b,z],[w*.88,b-.30,z]]}
 const rr=rings.map(ring)
 for(let i=0;i<rr.length-1;i++)for(let j=0;j<7;j++){
  add([rr[i][j],rr[i+1][j],rr[i+1][j+1],rr[i][j+1]],paint[j===3?0:j===2||j===4?1:j===1||j===5?2:3])
 }
 add(rr[0],paint[2]);add(rr[rr.length-1],paint[2])
 const roof=[[-1.50,.70,1.00],[-.86,.76,1.48],[-.32,.72,1.70],[.50,.70,1.70],[1.06,.73,1.52],[1.78,.73,.99]]
 for(let i=0;i<roof.length-1;i++){
  const [z,w,h]=roof[i],[z2,w2,h2]=roof[i+1]
  add([[-w,h,z],[w,h,z],[w2,h2,z2],[-w2,h2,z2]],glass[i===0?0:i===4?1:2],"#647383")
  for(const side of [-1,1])add([[side*w,h,z],[side*w2,h2,z2],[side*.91,1.01,z2],[side*.91,1.01,z]],glass[1],"#728293")
 }
 // four independently hinged door panels
 for(const [key,side,front] of [["frontDriverDoor",-1,true],["rearDriverDoor",-1,false],["frontPassengerDoor",1,true],["rearPassengerDoor",1,false]] as const){
  const a=front?-1.12:.12,b=front?.10:1.25,ang=opened(cs[key])?45*rad:0
  const swing=(z:number,y:number):V=>[side*(.99+Math.sin(ang)*(z-a)),y,a+Math.cos(ang)*(z-a)]
  add([swing(a,.57),swing(b,.57),swing(b,1.01),swing(a,1.01)],paint[1],alert(key)??"#83909D")
  if(ang)add([swing(a,1.01),swing(b,1.01),swing(b,1.43),swing(a,1.43)],glass[0],alert(key))
 }
 // front and rear lids rotate around hinges
 for(const [key,hinge,end] of [["frontTrunk",-1.43,-2.17],["rearTrunk",1.36,2.13]] as const){
  const ang=opened(cs[key])?55*rad:0
  const lid=(x:number,z:number):V=>[x,1.04+Math.sin(ang)*Math.abs(z-hinge),hinge+(z-hinge)*Math.cos(ang)]
  add([lid(-.73,hinge),lid(.73,hinge),lid(.69,end),lid(-.69,end)],paint[0],alert(key)??"#A1ACB9")
 }
 // wheels with 3D sidewalls and rims
 for(const x of [-.93,.93])for(const z of [-1.43,1.48]){
  const s=Math.sign(x),outer=x+s*.12,inner=x-s*.07
  for(let i=0;i<20;i++){
   const a=i*2*Math.PI/20,b=(i+1)*2*Math.PI/20
   const pt=(xx:number,t:number,r:number):V=>[xx,.37+r*Math.sin(t),z+r*Math.cos(t)]
   add([pt(inner,a,.36),pt(outer,a,.36),pt(outer,b,.36),pt(inner,b,.36)],"#22272D")
   add([pt(outer,a,.36),pt(outer,b,.36),pt(outer,b,.22),pt(outer,a,.22)],"#252A30")
   add([[outer,.37,z],pt(outer,a,.22),pt(outer,b,.22)],i%4===0?"#D5DBE3":"#737E8A")
  }
 }
 for(const x of [-.68,.68]){
  add([[x-.14,.79,-2.20],[x+.14,.79,-2.20],[x+.13,.89,-2.15],[x-.14,.89,-2.15]],"#F6FAFF","#C6D3E3")
  add([[x-.13,.76,2.24],[x+.13,.76,2.24],[x+.13,.87,2.18],[x-.13,.87,2.18]],"#DA5153")
 }
 add([[-.98,.85,1.55],[-.98-(opened(cs.chargePort)?.30:0),.85,1.80],[-.98-(opened(cs.chargePort)?.30:0),1.02,1.80],[-.98,1.02,1.55]],alert("chargePort")??paint[2],alert("chargePort")??"#8995A3")
 const a=yaw*rad,e=24*rad,co=Math.cos(a),si=Math.sin(a)
 const project=([x,y,z]:V)=>{const h=x*co-z*si,d=x*si+z*co;return [180+h*56,121-y*56*Math.cos(e)-d*56*Math.sin(e),d*Math.cos(e)-y*Math.sin(e)]}
 const sorted=faces.map(f=>({f,p:f.v.map(project)})).sort((a,b)=>b.p.reduce((s,p)=>s+p[2],0)/b.p.length-a.p.reduce((s,p)=>s+p[2],0)/a.p.length)
 const poly=sorted.map(({f,p})=>'<polygon points="'+p.map(q=>q[0].toFixed(1)+','+q[1].toFixed(1)).join(' ')+'" fill="'+f.fill+'" stroke="'+(f.line??f.fill)+'" stroke-width="'+(f.line?.startsWith("#E88")?2.2:.65)+'" stroke-linejoin="round"/>').join("")
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -35 360 225" width="360" height="225"><ellipse cx="180" cy="142" rx="119" ry="23" fill="#000" opacity=".12"/>'+poly+'</svg>'
}
