// Modified for Tesla Key Pro 1.0; thanks to alexcz-a11y (https://github.com/alexcz-a11y/tesla-key-scripting). Apache-2.0; see LICENSE and NOTICE.
// 原生系统列表、圆角分组与导航栏；数据来自实际 BLE 回包或本机缓存。
import { Button, HStack, Image, List, Navigation, ProgressView, Script, Section, Spacer, Text, VirtualNode, VStack, useEffect, ZStack } from "scripting"
import { SleepStatus, LockState, ClosureState, UserPresence } from "../core/proto_consts"
import { actions, autoConnect, disconnect, getState, refreshCar, refreshBody, refreshDrivingStatus, displayClosure, useApp } from "./store"
import { bodyLock, isLockedState } from "../core/widget_cmds"
import { recentDrivingStatus } from "../core/driving_status"
import type { ControlGroup } from "./controls"
import { MediaPanel } from "./media_panel"
import { CarOverview } from "./car_overview"
import { ParkingPositionCard } from "./parking_position_card"
import { Metric, LinkRow, fmt } from "./native"

const CHARGE:Record<string,string>={Unknown:"未知",Disconnected:"未插枪",NoPower:"桩无电",Starting:"正在开始",Charging:"充电中",Complete:"已充满",Stopped:"已停止",Calibrating:"校准中"}
export function HomePage(p:{onKeys:()=>void;onStats:()=>void;onGroup:(g:ControlGroup)=>void;foreground:boolean;isActive:()=>boolean;navigationDestination:VirtualNode}):VirtualNode {
 const s=useApp(), dismiss=Navigation.useDismiss()
 const ready=s.hasKey&&s.config.paired, busy=!!s.busy||s.carLoading
 const connected=s.conn==="connected", awake=s.status?.vehicleSleepStatus===SleepStatus.AWAKE
 const driving=ready&&connected&&s.live&&awake&&p.foreground?recentDrivingStatus(s.driving,Date.now()):null
 const ch=ready?s.car.charge??{}:{}, cl=ready?s.car.climate??{}:{}, tp=ready?s.car.tire??{}:{}, dr=ready?s.car.drive??{}:{}
 const status=ready?s.status:null
 const cs={frontTrunk:displayClosure(s,"frontTrunk"),rearTrunk:displayClosure(s,"rearTrunk"),chargePort:displayClosure(s,"chargePort")}
 const doors=[["frontDriverDoor","左前门"],["frontPassengerDoor","右前门"],["rearDriverDoor","左后门"],["rearPassengerDoor","右后门"]] as const
 const lock=bodyLock(status)
 const locked=isLockedState(lock)&&!s.selective
 const partial=s.selective||lock===LockState.SELECTIVE_UNLOCKED
 const lockText=locked?"已上锁":lock!=null?"未上锁":"待读取"
 const raw=ch.charging_state, state=raw?.type??(raw?Object.keys(raw)[0]:undefined)
 const battery=typeof ch.battery_level==="number"&&ch.battery_level>=0&&ch.battery_level<=100?ch.battery_level:undefined
 const km=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v*1.609344:undefined
 const range=km(ch.battery_range)
 const odo=typeof dr.odometer_in_hundredths_of_a_mile==="number"?km(dr.odometer_in_hundredths_of_a_mile/100):undefined
 const source=(cat:"charge"|"climate"|"drive"|"tire")=>{
   const t=s.carTimes[cat]
   return t!=null?new Date(t).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})+(connected&&!s.carMissing[cat]&&Date.now()-t<=120000?" · 蓝牙":" · 缓存"):"尚未读取"
 }
 const connection=connected?"蓝牙已连接":s.conn==="scanning"?"正在寻找车辆":s.conn==="connecting"?"正在连接":"蓝牙未连接"
 useEffect(()=>{
   if(!ready||!connected||!p.foreground)return
   let active=true
   let lastDriveAttempt=-Infinity
   let lastBulkAttempt=-Infinity
   const read=async()=>{
     const x=getState()
     if(!active||!p.isActive()||x.busy||x.carLoading||x.conn!=="connected")return
     if(!x.live||!x.statusAt||Date.now()-x.statusAt>45000)await refreshBody(true)
     const y=getState()
     if(!active||!p.isActive()||!y.live||y.busy||y.carLoading||y.status?.vehicleSleepStatus!==SleepStatus.AWAKE)return
     const now=Date.now()
     const drive=recentDrivingStatus(y.driving,now)
     if(now-lastDriveAttempt>=(drive?.inGear?4000:10000)){
       lastDriveAttempt=now
       await refreshDrivingStatus()
       return
     }
     if(now-lastBulkAttempt<15000)return
     lastBulkAttempt=now
     const cats=(["charge","closures","climate","media","mediaDetail","drive","update","tire"] as const).filter(c=>(!y.carTimes[c]||now-y.carTimes[c]!>60000)&&!(["tire","mediaDetail"].includes(c)&&y.carMissing[c]))
     await refreshCar(cats.slice(0,2),false,()=>active&&p.isActive())
   }
   const first=setTimeout(read,700)
   const timer=setInterval(read,2000)
   return ()=>{active=false;clearTimeout(first);clearInterval(timer)}
 },[ready,connected,p.foreground])
 const manual=async()=>{
   if(!ready)return p.onKeys()
   if(!awake&&!(await Dialog.confirm({title:"读取车辆数据",message:"车辆可能在休眠，继续会尝试唤醒车辆。",confirmLabel:"读取"})))return
   await refreshBody()
   await refreshCar(["charge","closures","climate","media","mediaDetail","drive","update","tire"],true)
 }
 const explicit=async(title:string,job:()=>unknown)=>{
   if(!ready||busy)return
   if(await Dialog.confirm({title,message:"请确认车辆已停稳，周围环境安全。",confirmLabel:"执行"}))await job()
 }
 const parts={...cs,...Object.fromEntries(doors.map(([key])=>[key,displayClosure(s,key)]))}
 const summary=[partial?"部分解锁":null,doors.every(([k])=>parts[k]===ClosureState.CLOSED)?"车门全关":doors.some(([k])=>parts[k]===ClosureState.OPEN||parts[k]===ClosureState.AJAR)?"有车门打开":"车门状态待读取",status?.userPresence===UserPresence.PRESENT?"车内有人":status?.userPresence===UserPresence.NOT_PRESENT?"车内无人":null,awake?"车机唤醒":status?.vehicleSleepStatus===SleepStatus.ASLEEP?"车机休眠":null].filter(Boolean).join(" · ")
 const updated=s.statusAt?new Date(s.statusAt).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})+" 更新":"尚未读取"
 const onPart=(key:string)=>{
   if(!ready||busy||!s.live)return
   if(key==="frontTrunk")return actions.frunk()
   if(key==="rearTrunk")return explicit(cs.rearTrunk===ClosureState.CLOSED?"打开后备箱":"关闭后备箱",()=>actions.trunk(cs.rearTrunk))
   if(key==="chargePort")return explicit(cs.chargePort===ClosureState.CLOSED?"打开充电口":"关闭充电口",()=>actions.chargePort(cs.chargePort))
   const door=doors.find(([k])=>k===key)
   if(door)return explicit("弹开"+door[1],()=>actions.door(door[0]))
 }
 return <List navigationDestination={p.navigationDestination} listStyle="insetGrouped" navigationTitle="我的车辆" navigationBarTitleDisplayMode="large" toolbar={{
   cancellationAction:<Button title="关闭" action={dismiss}/>,
   primaryAction:<Button title="设置" action={p.onKeys}/>
 }}>
   <Section>
     <VStack alignment="leading" spacing={14} padding={{top:10,bottom:10}}>
       <HStack alignment="top" spacing={8}>
         <VStack alignment="leading" spacing={5}>
           <Text font="title2" fontWeight="bold">Model Y</Text>
           <Text font="caption" foregroundStyle="secondaryLabel">{connection} · {awake?"车辆已唤醒":status?.vehicleSleepStatus===SleepStatus.ASLEEP?"休眠中":"状态未知"}</Text>
         </VStack>
         <Spacer minLength={0}/>
         {driving ? <VStack alignment="trailing" spacing={4}>
           {driving.speedKmh !== undefined ? <Text font="title3" fontWeight="semibold">{`${driving.speedKmh} km/h`}</Text> : null}
           <Text font="caption" foregroundStyle="secondaryLabel">{driving.label}</Text>
         </VStack> : null}
       </HStack>
       <HStack alignment="firstTextBaseline"><Text font="largeTitle" fontWeight="semibold" foregroundStyle="label">{fmt(battery,"%")}</Text><Spacer/><VStack alignment="trailing" spacing={3}><Text font="title2" fontWeight="semibold">{fmt(range," km")}</Text><Text font="caption" foregroundStyle="secondaryLabel">表显续航</Text></VStack></HStack>
       {battery!=null?<ProgressView value={battery} total={100} progressViewStyle="linear" tint="#30B96A"/>:<Text font="caption" foregroundStyle="secondaryLabel">尚未读取电量</Text>}
       <HStack><Image systemName={locked?"lock.fill":lock!=null?"lock.open":"lock"} foregroundStyle="secondaryLabel"/><Text font="subheadline">{lockText}{partial?" · 部分解锁":""}{!s.live&&status?" · 缓存":""}</Text><Spacer/><Text font="caption" foregroundStyle="secondaryLabel">{state?CHARGE[state]??state:"充电未知"}</Text></HStack>
       <HStack alignment="firstTextBaseline" spacing={8}>
         <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}>{source("charge")}</Text>
         <Spacer minLength={0}/>
         <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}
           multilineTextAlignment="trailing">
           信号 {fmt(s.rssi," dBm")} · {status?.userPresence===UserPresence.PRESENT?"车内有人":status?.userPresence===UserPresence.NOT_PRESENT?"车内无人":"人员状态未报告"}
         </Text>
       </HStack>
     </VStack>
   </Section>
   <Section>
     <CarOverview summary={summary} updated={updated} parts={parts} live={s.live&&connected} busy={busy} enabled={ready} locked={lock==null?undefined:locked} onPart={onPart} onLock={()=>explicit(locked?"解锁":"上锁",locked?actions.unlock:actions.lock)}/>
   </Section>
   <ParkingPositionCard vin={s.config.vin} vehicleReady={ready} vehicleBusy={busy}
     automaticReady={p.foreground && ready && connected && s.live && awake}
     driving={driving?.inGear ?? (status?.userPresence === UserPresence.PRESENT)}
     foreground={p.foreground} isActive={p.isActive} />
   <Section header={<Text>车辆功能</Text>}>
     <LinkRow title="车身与连接" detail="前后备箱、充电口、寻车" symbol="car.fill" action={()=>p.onGroup("body")}/>
     <LinkRow title="空调与座椅" symbol="fan" action={()=>p.onGroup("climate")}/>
     <LinkRow title="充电管理" symbol="bolt.circle" action={()=>p.onGroup("charge")}/>
     <LinkRow title="车门与安全" symbol="lock.shield" action={()=>p.onGroup("security")}/>
     <LinkRow title="胎压" symbol="gauge" action={()=>p.onGroup("tire")}/>
     <LinkRow title="高级设置" symbol="gearshape" action={()=>p.onGroup("advanced")}/>
   </Section>
   <Section header={<Text>媒体</Text>}><MediaPanel s={s}/></Section>
   <Section header={<Text>蓝牙连接与刷新</Text>}>
     <LinkRow title="刷新车身状态" detail="只读取车锁、车门及开合件，不主动唤醒车机" symbol="arrow.triangle.2.circlepath" action={()=>refreshBody()} disabled={!ready||busy} disclosure={false}/>
     <LinkRow title="唤醒车机" symbol="power" action={()=>explicit("唤醒车机",actions.wake)} disabled={!ready||busy}/>
     {Script.supportsMinimization()?<LinkRow title="收起到后台" symbol="arrow.down.right.and.arrow.up.left" action={()=>void Script.minimize()}/>:null}
     <LinkRow title={s.carLoading?"正在读取…":"刷新蓝牙车况"} detail="仅手动刷新可唤醒休眠车辆" symbol="arrow.clockwise" action={manual} disabled={busy} disclosure={false}/>
     {s.connErr?<Text font="caption" foregroundStyle="secondaryLabel">{s.connErr}</Text>:null}
     {s.carErr?<Text font="caption" foregroundStyle="secondaryLabel">{s.carErr}</Text>:null}
     {!ready?<LinkRow title="配对蓝牙钥匙" detail="请使用车辆实体钥匙卡" symbol="key.fill" action={p.onKeys}/>:!connected?<LinkRow title="连接车辆" symbol="antenna.radiowaves.left.and.right" action={autoConnect} disabled={busy} disclosure={false}/>:<LinkRow title="断开蓝牙" symbol="bolt.slash" action={disconnect} disabled={busy} disclosure={false}/>}
   </Section>
   <Section header={<Text>本机统计</Text>}>
     <LinkRow title="行车统计" detail="本机里程、电量、续航采样" symbol="chart.bar.xaxis" action={p.onStats}/>
   </Section>
   <Section header={<Text>车辆数据</Text>}>
     <Metric title="车内温度" detail={source("climate")} value={fmt(cl.inside_temp_celsius,"°C",1)} symbol="thermometer.medium"/>
     <Metric title="车外温度" detail={source("climate")} value={fmt(cl.outside_temp_celsius,"°C",1)} symbol="sun.max"/>
     <Metric title="累计里程" detail={source("drive")} value={fmt(odo," km",1)} symbol="speedometer"/>
     <Metric title="充电功率" detail={source("charge")} value={fmt(ch.charger_power," kW",1)} symbol="bolt.fill"/>
     <Metric title="充电上限" detail={source("charge")} value={fmt(ch.charge_limit_soc,"%")} symbol="battery.75percent"/>
     <Metric title="本次充入" detail={source("charge")} value={fmt(ch.charge_energy_added," kWh",1)} symbol="bolt.fill"/>
     <Metric title="预计充满" detail={source("charge")} value={fmt(ch.minutes_to_full_charge," 分钟")} symbol="clock"/>
   </Section>
   <Section header={<Text>胎压 · 蓝牙 · bar</Text>} footer={<Text>车辆未返回的字段显示 —，不是 0。部分车型蓝牙接口不返回胎压。</Text>}>
     <HStack><Text>左前  {fmt(tp.tpms_pressure_fl,"",2)}</Text><Spacer/><Text>右前  {fmt(tp.tpms_pressure_fr,"",2)}</Text></HStack>
     <HStack><Text>左后  {fmt(tp.tpms_pressure_rl,"",2)}</Text><Spacer/><Text>右后  {fmt(tp.tpms_pressure_rr,"",2)}</Text></HStack>
   </Section>

 </List>
}
