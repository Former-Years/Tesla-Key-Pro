// Modified for Tesla Key Pro 1.0; thanks to alexcz-a11y (https://github.com/alexcz-a11y/tesla-key-scripting). Apache-2.0; see LICENSE and NOTICE.
// Tesla Key Pro · 原生系统风格小组件。仅使用本地缓存，不加载旧版线框图及色块素材。
import { Button, DynamicShapeStyle, EnvironmentValuesReader, HStack, Image, Spacer, Text, VirtualNode, VStack, Widget, ZStack } from "scripting"
import { presentClassic } from "./widget_classic"
import { CommandIntent } from "./app_intents"
import { bodyClosure, bodyLock, closureLabel, loadSnapshot, Snapshot, WIDGET_DOORS, WidgetCommand } from "./core/widget_cmds"
import { ClosureState, LockState } from "./core/proto_consts"

const BG:DynamicShapeStyle={light:"#FFFFFF",dark:"#1C1C1E"}
const MAIN:DynamicShapeStyle={light:"#1C1C1E",dark:"#FFFFFF"}
const DIM:DynamicShapeStyle={light:"#636366",dark:"#AEAEB2"}
const BLUE:DynamicShapeStyle={light:"#007AFF",dark:"#64A8FF"}
type Part="lock"|"frunk"|"trunk"|"charge"|"door_fl"|"door_fr"|"door_rl"|"door_rr"
const LABEL:Record<Part,string>={lock:"车锁",frunk:"前备箱",trunk:"后备箱",charge:"充电口",door_fl:"左前门",door_fr:"右前门",door_rl:"左后门",door_rr:"右后门"}
const ICON:Record<Part,string>={lock:"lock.fill",frunk:"car.front.waves.up",trunk:"car.rear",charge:"bolt.car",door_fl:"car.side",door_fr:"car.side",door_rl:"car.side",door_rr:"car.side"}
const KEYS:Partial<Record<Part,string>>={...WIDGET_DOORS,frunk:"frontTrunk",trunk:"rearTrunk",charge:"chargePort"}
function num(v:unknown,u="",d=0){return typeof v==="number"&&Number.isFinite(v)?v.toFixed(d)+u:"—"}
function when(at:unknown){return typeof at==="number"&&Number.isFinite(at)?new Date(at).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}):"未读取"}
function cache():{car?:Record<string,any>;at?:number;times?:Record<string,number>}|null {try{
 const c=Storage.get<{vin?:string;paired?:boolean}>("tesla_key.config.v1")
 const d=Storage.get<{vin?:string;car?:Record<string,any>;at?:number;times?:Record<string,number>}>("tesla_key.car.v1")
 return c?.paired&&c.vin&&d?.vin===c.vin?d:null
}catch{return null}}
function partInfo(p:Part,s:Snapshot|null):{status:string;command:WidgetCommand|null;label:string;icon:string} {
 if(p==="lock"){
   const l=bodyLock(s?.status)
   if(s?.selective||l===LockState.SELECTIVE_UNLOCKED)return {status:"未上锁",command:"lock",label:"上锁",icon:"lock.open"}
   if(l===LockState.LOCKED||l===LockState.INTERNAL_LOCKED)return {status:"已上锁",command:"unlock",label:"解锁",icon:"lock.fill"}
   if(l===LockState.UNLOCKED)return {status:"未上锁",command:"lock",label:"上锁",icon:"lock.open"}
   return {status:"待读取",command:null,label:"",icon:"lock"}
 }
 const key=KEYS[p]!,v=bodyClosure(s?.status,key)
 const closed=v===ClosureState.CLOSED,open=v===ClosureState.OPEN||v===ClosureState.AJAR
 const status=closureLabel(v)
 let command:WidgetCommand|null=null
 if(closed)command=p==="frunk"?"frunk_open":p==="trunk"?"trunk_open":p==="charge"?"charge_open":p as WidgetCommand
 if(open&&(p==="trunk"||p==="charge"))command=p==="trunk"?"trunk_close":"charge_close"
 return {status,command,label:command?(open?"关闭":"打开"):"",icon:ICON[p]}
}
function Control(p:{part:Part;snap:Snapshot|null;compact?:boolean}):VirtualNode {
 const a=partInfo(p.part,p.snap)
 const body=<VStack spacing={4} frame={{maxWidth:"infinity"}}>
   <Image systemName={a.icon} font={p.compact?"title3":"title2"} foregroundStyle={a.command?BLUE:DIM}/>
   <Text font="caption" fontWeight="semibold" lineLimit={1} minScaleFactor={0.7} foregroundStyle={MAIN}>{LABEL[p.part]}</Text>
   <Text font="caption" lineLimit={1} minScaleFactor={0.7} foregroundStyle={DIM}>{a.command?a.label+" · ":""}{a.status}</Text>
 </VStack>
 // 状态未知时不执行开合类指令；上锁仍是固定指令。按钮名明确区分动作和缓存状态。
 return a.command?<Button intent={CommandIntent({cmd:a.command})} buttonStyle="plain" accessibilityLabel={LABEL[p.part]+"，"+a.label}>{body}</Button>:body
}
function Header(p:{snap:Snapshot|null}):VirtualNode {
 const d=cache(),ch=d?.car?.charge??{},a=partInfo("lock",p.snap)
 return <HStack spacing={8}>
   <VStack alignment="leading" spacing={3}><Text font="caption" foregroundStyle={DIM}>TESLA KEY PRO</Text><Text font="title3" fontWeight="semibold" foregroundStyle={MAIN}>{a.status}</Text></VStack>
   <Spacer/>
   <VStack alignment="trailing" spacing={3}><Text font="title2" fontWeight="semibold" foregroundStyle={MAIN}>{num(ch.battery_level,"%")}</Text><Text font="caption" foregroundStyle={DIM}>电量 · {when(d?.times?.charge)}</Text></VStack>
 </HStack>
}
function Dashboard():VirtualNode{
 const d=cache(),ch=d?.car?.charge??{},cl=d?.car?.climate??{},tp=d?.car?.tire??{}
 const range=typeof ch.battery_range==="number"?ch.battery_range*1.609344:undefined
 return <VStack alignment="leading" spacing={5}>
   <Text font="caption" foregroundStyle={DIM}>车辆数据 · 本地缓存</Text>
   <HStack alignment="firstTextBaseline"><Text font="largeTitle" fontWeight="bold" foregroundStyle={MAIN}>{num(ch.battery_level,"%")}</Text><Spacer/><Text font="headline" foregroundStyle={MAIN}>{num(range," km")}</Text></HStack>
   <Text font="footnote" lineLimit={1} foregroundStyle={MAIN}>车内 {num(cl.inside_temp_celsius,"°C",1)} · 车外 {num(cl.outside_temp_celsius,"°C",1)}</Text>
   <Text font="caption" lineLimit={1} minScaleFactor={0.7} foregroundStyle={DIM}>胎压 {num(tp.tpms_pressure_fl,"",1)} / {num(tp.tpms_pressure_fr,"",1)} / {num(tp.tpms_pressure_rl,"",1)} / {num(tp.tpms_pressure_rr,"",1)} bar</Text>
   <Text font="caption" foregroundStyle={DIM}>最近读取 {when(d?.at)}</Text>
 </VStack>
}
function View():VirtualNode {
 const snap=loadSnapshot(),family=Widget.family,parameter=String(Widget.parameter??"").trim().toLowerCase().replace(/^classic:/,"")
 const lock=partInfo("lock",snap)
 if(family==="accessoryCircular"||family==="accessoryInline"||family==="accessoryRectangular")return <Text font="caption" lineLimit={1}>{lock.status}</Text>
 let body:VirtualNode
 if(parameter==="dashboard")body=<Dashboard/>
 else if(family==="systemLarge"||family==="systemExtraLarge"||family==="systemExtraLargePortrait")body=<VStack alignment="leading" spacing={12}>
   <Header snap={snap}/><Spacer minLength={0}/>
   <HStack spacing={8}>{(["lock","frunk","trunk","charge"] as Part[]).map(part=><Control key={part} part={part} snap={snap}/>)}</HStack><Spacer minLength={0}/>
   <HStack spacing={8}>{(["door_fl","door_fr","door_rl","door_rr"] as Part[]).map(part=><Control key={part} part={part} snap={snap}/>)}</HStack><Spacer minLength={0}/>
   <Text font="caption" foregroundStyle={DIM}>车身缓存 · {when(snap?.at)}</Text>
 </VStack>
 else if(family==="systemMedium")body=<VStack alignment="leading" spacing={10}>
   <Header snap={snap}/><Spacer minLength={0}/>
   <HStack spacing={5}>{(["lock","frunk","trunk","charge"] as Part[]).map(part=><Control key={part} part={part} snap={snap} compact/>)}</HStack>
 </VStack>
 else {const part:Part=Object.prototype.hasOwnProperty.call(LABEL,parameter)?parameter as Part:"lock";body=<VStack alignment="center" spacing={6}><Text font="caption" foregroundStyle={DIM}>Tesla Key Pro</Text><Spacer minLength={0}/><Control part={part} snap={snap}/><Spacer minLength={0}/><Text font="caption" foregroundStyle={DIM}>{when(snap?.at)} 缓存</Text></VStack>}
 return <EnvironmentValuesReader keys={["widgetRenderingMode"]}>{env=>{
   const plain=env.widgetRenderingMode==="accented"||Widget.isTransparentMode||Widget.isBlurMode
   return <ZStack frame={{maxWidth:"infinity",maxHeight:"infinity"}} widgetBackground={plain?"clear":BG}><VStack padding={12} frame={{maxWidth:"infinity",maxHeight:"infinity"}}>{body}</VStack></ZStack>
 }}</EnvironmentValuesReader>
}
// Original wireframe default. Preserve optional Pro dashboard and small frunk.
const style=String(Widget.parameter??"").trim().toLowerCase()
const family=Widget.family
const smallFrunk=family==="systemSmall"&&(style==="frunk"||style==="classic:frunk")
if(style==="dashboard"||smallFrunk||family==="accessoryCircular"||family==="accessoryRectangular"||family==="accessoryInline"){
 Widget.present(<View/>,{policy:"after",date:new Date(Date.now()+15*60*1000)})
}else{
 void presentClassic().catch(e=>Widget.present(<VStack spacing={8}><Text font="headline">车辆状态加载失败</Text><Text font="caption">{String(e?.message??e)}</Text></VStack>,{policy:"after",date:new Date(Date.now()+15*60*1000)}))
}
