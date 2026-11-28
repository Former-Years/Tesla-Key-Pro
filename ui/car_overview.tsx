import { Button,HStack,Image,Spacer,SVG,Text,VStack,ZStack,VirtualNode,modifiers,Script,Path } from "scripting"
import { ClosureState as C } from "../core/proto_consts"
import { topCarSvg } from "../core/classic_top_car"
import { closureLabel } from "../core/widget_cmds"
type Parts=Record<string,number|undefined>
type Props={parts:Parts;live:boolean;busy:boolean;enabled:boolean;locked:boolean|undefined;summary:string;updated:string;onPart:(key:string)=>unknown;onLock:()=>unknown}
const names:Record<string,string>={frontDriverDoor:"左前门",rearDriverDoor:"左后门",frontPassengerDoor:"右前门",rearPassengerDoor:"右后门",frontTrunk:"前备箱",rearTrunk:"后备箱",chargePort:"充电口",lock:"车锁"}
const art:Record<string,string>={frontTrunk:"frunk",rearTrunk:"trunk",chargePort:"charge",lock:"lock"}
function asset(n:string){return Path.join(Script.directory,"assets","widget-r2",n)}
function homeHero(t:string){return Path.join(Script.directory,"assets","home-wireframe","modely_"+t+".png")}
function isOpen(v:number|undefined){return v===C.OPEN||v===C.AJAR}
function can(p:Props,k:string){if(!p.enabled||!p.live||p.busy)return false;if(k==="lock")return p.locked!=null;return p.parts[k]===C.CLOSED||(isOpen(p.parts[k])&&(k==="rearTrunk"||k==="chargePort"))}
function hit(p:Props,k:string,w:number){
 return <Button buttonStyle="plain" disabled={!can(p,k)} action={()=>void p.onPart(k)}><Text frame={{width:w,height:44}} contentShape="rect"> </Text></Button>
}
function tile(p:Props,k:string):VirtualNode{
 const v=p.parts[k],opened=k==="lock"?p.locked===false:isOpen(v),state=k==="lock"?(p.locked==null?"待读取":p.locked?"已上锁":"未上锁"):closureLabel(v)
 const base="large_"+art[k]+"_"+(opened?1:0)
 const activeText={light:"#FFFFFF",dark:"#0A0B0D"}
 const content=<ZStack frame={{maxWidth:"infinity",height:81}}>
   {opened?<VStack modifiers={modifiers().frame({maxWidth:"infinity",maxHeight:"infinity"}).background({style:{light:"#202329",dark:"#ECEFF2"},shape:"containerRelative"})}>{[]}</VStack>:<Image filePath={{light:asset("tile_large_l.png"),dark:asset("tile_large_d.png")}} resizable modifiers={modifiers().frame({maxWidth:"infinity",height:81}).clipShape("containerRelative")}/>}
   <VStack spacing={4} frame={{maxWidth:"infinity",minHeight:76}}>
    <Image filePath={{light:asset(base+(opened?"_d.png":"_l.png")),dark:asset(base+(opened?"_l.png":"_d.png"))}} resizable modifiers={modifiers().scaleToFit().frame({width:52,height:34})}/>
    <Text font="footnote" fontWeight="semibold" foregroundStyle={opened?activeText:"label"}>{names[k]}</Text>
    
   </VStack>
   </ZStack>
 return can(p,k)?<Button buttonStyle="plain" accessibilityLabel={names[k]+" · "+state} action={()=>void(k==="lock"?p.onLock():p.onPart(k))}>{content}</Button>:content
}
export function CarOverview(p:Props):VirtualNode{
 const doorKeys=["frontDriverDoor","rearDriverDoor","frontPassengerDoor","rearPassengerDoor"]
 const doorMenu=async()=>{
  const labels=doorKeys.map(k=>({label:names[k]+" · "+closureLabel(p.parts[k])}))
  const i=await Dialog.actionSheet({title:"车门操作",actions:labels})
  if(i!=null&&doorKeys[i]&&can(p,doorKeys[i]))await p.onPart(doorKeys[i])
 }
 return <VStack spacing={10} frame={{maxWidth:"infinity"}} listRowInsets={0} padding={{top:18,bottom:14,leading:0,trailing:0}}>
  <HStack alignment="top" spacing={6} padding={{leading:20,trailing:20,top:0,bottom:0}}>
   <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
    <Text font="title" fontWeight="semibold">{p.locked==null?"待读取":p.locked?"已上锁":"未上锁"}</Text>
    <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>{p.summary}</Text>
    <Text font="caption2" foregroundStyle="secondaryLabel">Model Y · {p.updated}</Text>
   </VStack>
   <ZStack frame={{width:115,height:88}}>
    <SVG code={{light:topCarSvg(p.parts,true),dark:topCarSvg(p.parts,false)}} resizable modifiers={modifiers().scaleToFit().frame({width:130,height:76}).offset({x:2.5,y:0})}/>
    <VStack spacing={0}><HStack spacing={0}>{hit(p,"frontPassengerDoor",65)}{hit(p,"rearPassengerDoor",50)}</HStack><HStack spacing={0}>{hit(p,"frontDriverDoor",65)}{hit(p,"rearDriverDoor",50)}</HStack></VStack>
   </ZStack>
  </HStack>
  {/* Full-bleed image determines its own height; overlay cannot enlarge the row. */}
  <Image filePath={{light:homeHero("l"),dark:homeHero("d")}} resizable aspectRatio={{value:1359/634,contentMode:"fit"}} frame={{maxWidth:"infinity"}} overlay={
    <HStack spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
      <Button buttonStyle="plain" disabled={!can(p,"frontTrunk")} accessibilityLabel="前备箱" action={()=>void p.onPart("frontTrunk")}><Text frame={{width:68,maxHeight:"infinity"}} contentShape="rect"> </Text></Button>
      <Button buttonStyle="plain" disabled={!p.enabled||!p.live||p.busy} accessibilityLabel="车门操作" action={doorMenu}><Text frame={{maxWidth:"infinity",maxHeight:"infinity"}} contentShape="rect"> </Text></Button>
      <Button buttonStyle="plain" disabled={!can(p,"rearTrunk")} accessibilityLabel="后备箱" action={()=>void p.onPart("rearTrunk")}><Text frame={{width:68,maxHeight:"infinity"}} contentShape="rect"> </Text></Button>
    </HStack>
  }/>
  <HStack spacing={8} padding={{leading:20,trailing:20,top:0,bottom:0}}>{["lock","frontTrunk","rearTrunk","chargePort"].map(k=>tile(p,k))}</HStack>
  <Text font="caption2" foregroundStyle="secondaryLabel" padding={{leading:20,trailing:20,top:0,bottom:0}}>{p.live?"点击车身、俯视四门或下方部件操作":"非实时状态 · 连接后操作"}</Text>
 </VStack>
}
