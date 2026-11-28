// Tesla Key Pro 1.0 — original local illustration, inspired by Model Y proportions.
// No remote images, no proprietary Tesla asset; the diagram reflects actual BLE states.
import { ClosureState as C } from "./proto_consts"
export type CarParts=Record<string,number|undefined>
const KEYS=["frontDriverDoor","rearDriverDoor","frontPassengerDoor","rearPassengerDoor","frontTrunk","rearTrunk","chargePort"] as const
const moving=(v:number|undefined)=>v===C.OPEN||v===C.AJAR||v===C.OPENING||v===C.CLOSING
const opened=(v:number|undefined)=>v===C.OPEN||v===C.AJAR||v===C.OPENING
const unknown=(v:number|undefined)=>v==null||v===C.UNKNOWN||v===C.FAILED_UNLATCH
const cache=new Map<string,string>()
export function carDiagramSvg(cs:CarParts,light:boolean):string{
 const key=(light?"l":"d")+KEYS.map(k=>cs[k]??"x").join(",")
 const hit=cache.get(key);if(hit)return hit
 const line=light?"#8793A0":"#A4AFBB",shade=light?"#75818F":"#596675",orange="#E88B35"
 const style=(v:number|undefined)=>'stroke="'+(moving(v)?orange:line)+'" stroke-width="'+(moving(v)?2.5:1.1)+'"'+(unknown(v)?' stroke-dasharray="4 4"':'')
 const panel=(k:string,d:string,raised:string)=>{
  const v=cs[k]
  return '<path data-part="'+k+'" d="'+d+'" fill="'+(opened(v)?"#27303B":"url(#paint)")+'" '+style(v)+'/>'+(opened(v)?'<path d="'+raised+'" fill="url(#paint)" '+style(v)+'/>':"")
 }
 const door=(k:string,right:boolean,rear:boolean)=>{
  const v=cs[k],flip=right?' transform="translate(220 0) scale(-1 1)"':''
  const closed=rear?"M57 177 L72 177 L76 234 L61 247 Q56 232 57 177Z":"M58 111 L72 125 L72 172 L57 172Z"
  const open=rear?"M57 177 L20 190 Q12 220 29 244 L61 247 L76 234 L72 177Z":"M58 111 L16 127 L12 168 L57 172 L72 172 L72 125Z"
  return '<g'+flip+'><path data-part="'+k+'" d="'+(opened(v)?open:closed)+'" fill="'+(opened(v)?"url(#paint)":"url(#side)")+'" '+style(v)+'/>'+(opened(v)?'<path d="'+(rear?"M54 183 L27 193 L25 222 L59 233":"M55 117 L24 133 L22 161 L58 166")+'" fill="url(#glass)" stroke="#56616D"/>':"")+'</g>'
 }
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 334" width="220" height="334">'
 +'<defs>'
 +'<linearGradient id="paint" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8996A4"/><stop offset=".13" stop-color="#E1E5EA"/><stop offset=".36" stop-color="#FAFBFC"/><stop offset=".62" stop-color="#F2F4F6"/><stop offset=".87" stop-color="#CAD2DA"/><stop offset="1" stop-color="#83909D"/></linearGradient>'
 +'<linearGradient id="side" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8C9AA9"/><stop offset=".5" stop-color="#E7EBEF"/><stop offset="1" stop-color="#B3BEC9"/></linearGradient>'
 +'<linearGradient id="glass" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="#657887"/><stop offset=".32" stop-color="#26343F"/><stop offset=".8" stop-color="#111820"/><stop offset="1" stop-color="#485B69"/></linearGradient>'
 +'<linearGradient id="roof" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#263541"/><stop offset=".3" stop-color="#405766"/><stop offset=".47" stop-color="#192630"/><stop offset="1" stop-color="#101920"/></linearGradient>'
 +'<linearGradient id="rubber" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0D1014"/><stop offset=".5" stop-color="#3C434A"/><stop offset="1" stop-color="#0E1115"/></linearGradient>'
 +'</defs>'
 +'<ellipse cx="110" cy="167" rx="69" ry="154" fill="#000000" opacity="'+(light?".08":".18")+'"/>'
 +'<g fill="url(#rubber)"><rect x="47" y="59" width="22" height="48" rx="8"/><rect x="151" y="59" width="22" height="48" rx="8"/><rect x="47" y="244" width="22" height="48" rx="8"/><rect x="151" y="244" width="22" height="48" rx="8"/></g>'
 +'<path d="M110 11 C85 11 69 17 60 34 Q49 55 49 91 L50 250 Q50 286 65 307 Q80 323 110 323 Q140 323 155 307 Q170 286 170 250 L171 91 Q171 55 160 34 C151 17 135 11 110 11Z" fill="url(#paint)" stroke="'+line+'" stroke-width="1.7"/>'
 +'<path d="M55 43 Q61 24 85 20 M165 43 Q159 24 135 20 M55 100 L54 249 Q54 289 74 307 M165 100 L166 249 Q166 289 146 307" fill="none" stroke="#FFFFFF" stroke-opacity=".64" stroke-width="1.5"/>'
 // Model Y tapered hood and wraparound front lamps.
 +panel("frontTrunk","M73 36 Q110 25 147 36 L155 76 L142 87 H78 L65 76Z","M73 35 L65 13 Q110 -2 155 13 L147 35Z")
 +'<path d="M59 38 Q68 30 80 31 L75 38 Q63 43 55 55Z M161 38 Q152 30 140 31 L145 38 Q157 43 165 55Z" fill="#DCEAF6" stroke="#768B9C" stroke-width="1.1"/>'
 +'<path d="M58 48 Q65 37 76 35 M162 48 Q155 37 144 35" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>'
 +'<path d="M82 19 Q110 14 138 19 M77 23 Q110 18 143 23" fill="none" stroke="'+shade+'" stroke-opacity=".55"/>'
 // Windscreen, glass roof and rear hatch glass.
 +'<path d="M78 90 Q110 78 142 90 L154 122 Q110 131 66 122Z" fill="url(#glass)" stroke="#52616C" stroke-width="1.3"/>'
 +'<path d="M81 92 Q110 83 139 92 L144 104 Q110 93 76 104Z" fill="#D4E3ED" opacity=".17"/>'
 +'<path d="M76 128 Q110 134 144 128 L145 222 Q110 234 75 222Z" fill="url(#roof)" stroke="#536570" stroke-width="1.2"/>'
 +'<path d="M82 135 L94 138 L89 219 L80 216Z" fill="#DAEAF4" opacity=".09"/>'
 +'<path d="M78 179 Q110 183 142 179" fill="none" stroke="#0B1118" stroke-width="2.2"/>'
 +'<path d="M76 229 Q110 241 144 229 L153 263 Q110 275 67 263Z" fill="url(#glass)" stroke="#52616C" stroke-width="1.2"/>'
 +'<path d="M80 237 Q110 247 140 237 M76 246 Q110 256 144 246" stroke="#A6BAC9" opacity=".12" fill="none"/>'
 +'<path d="M70 128 L74 173 H62 L59 119Z M62 179 H74 L75 231 L63 240Z M150 128 L146 173 H158 L161 119Z M158 179 H146 L145 231 L157 240Z" fill="url(#glass)" stroke="#6D7985" stroke-width=".8"/>'
 +'<path d="M53 111 L39 103 Q29 101 29 109 Q30 117 51 123Z M167 111 L181 103 Q191 101 191 109 Q190 117 169 123Z" fill="url(#paint)" stroke="'+line+'"/>'
 +door("frontDriverDoor",false,false)+door("rearDriverDoor",false,true)+door("frontPassengerDoor",true,false)+door("rearPassengerDoor",true,true)
 +'<g stroke="#667481" stroke-width="2" stroke-linecap="round"><path d="M59 159 L68 159 M59 216 L68 216 M152 159 L161 159 M152 216 L161 216"/></g>'
 +panel("rearTrunk","M67 267 Q110 279 153 267 L156 295 Q110 315 64 295Z","M67 267 L56 302 Q110 335 164 302 L153 267Z")
 +'<path d="M58 279 Q71 287 84 291 L82 297 Q67 293 59 287Z M162 279 Q149 287 136 291 L138 297 Q153 293 161 287Z" fill="#A6252B" stroke="#85232B"/>'
 +'<path d="M61 283 L81 293 M159 283 L139 293" stroke="#EE6C65" stroke-width="2.1" stroke-linecap="round"/>'
 +'<path d="M83 309 Q110 318 137 309" stroke="'+shade+'" fill="none"/>'
 +'<path data-part="chargePort" d="'+(opened(cs.chargePort)?"M55 257 L35 251 L30 266 L53 277Z":"M55 257 L62 260 L61 274 L54 271Z")+'" fill="'+(moving(cs.chargePort)?orange:"#82909F")+'" '+style(cs.chargePort)+'/>'
 +'</svg>'
 if(cache.size>=48)cache.clear()
 cache.set(key,svg);return svg
}
