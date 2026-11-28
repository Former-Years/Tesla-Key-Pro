// Modified for Tesla Key Pro 1.0; thanks to alexcz-a11y (https://github.com/alexcz-a11y/tesla-key-scripting). Apache-2.0; see LICENSE and NOTICE.
// 全部功能（G-Controls）：车机（Infotainment）状态与指令（M7 第一、二档 + 媒体）
// 数据来自 GetVehicleData，没有读到的一律显示「—」，不伪造数值。车机睡着时不自动读取，轻点标题块才会唤醒并读取
import { Button, List, Section, Text, VirtualNode, useEffect } from "scripting"
import { Metric, LinkRow, fmt, clock } from "./native"
import { closureLabel } from "../core/widget_cmds"
import { ClosureState, SleepStatus } from "../core/proto_consts"
import { Msg } from "../client/dispatcher"
import { HeaterLevel, KeeperMode, Seat, CATEGORIES, Category } from "../client/infotainment"
import { actions, carActions, refreshBody, refreshCar, displayClosure, getState, useApp, runScene } from "./store"

const DASH: string = "—"

/** Void 成员组成的 oneof（如 ChargingState）解码后是 { Charging: {}, type: "Charging" } */
function oneofName(o: Msg | undefined): string | null {
  if (!o) return null
  if (typeof o.type === "string") return o.type
  return Object.keys(o)[0] ?? null
}

const deg = (v: number | undefined): string => (v == null ? DASH : `${v.toFixed(1)}°`)
const bar = (v: number | undefined): string => (v == null ? DASH : v.toFixed(1))
const hhmm = (t: number): string => {
  const d: Date = new Date(t)
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

const CHARGING_ZH: Record<string, string> = {
  Unknown: "未知", Disconnected: "未插枪", NoPower: "桩无电", Starting: "正在开始",
  Charging: "充电中", Complete: "已充满", Stopped: "已停止", Calibrating: "校准中",
}
const HEATER_ZH: string[] = ["关", "低", "中", "高"]
const HEATER_LEVELS: HeaterLevel[] = ["OFF", "LOW", "MED", "HIGH"]
const KEEPER_ZH: Record<string, string> = { Unknown: "未知", Off: "关", On: "保持", Dog: "狗模式", Party: "露营" }
const UPDATE_EN: Record<string, string> = {
  Unknown: "Unknown", Installing: "Installing", Scheduled: "Scheduled", Available: "Available",
  DownloadingWifiWait: "Wi-Fi wait", Downloading: "Downloading",
}
const PLAYBACK_EN: string[] = ["Stopped", "Playing", "Paused"]

/** 弹出动作列表，选中后执行对应函数 */
async function sheet(title: string, message: string | undefined, items: { label: string; run: () => unknown; destructive?: boolean }[]): Promise<void> {
  const i: number | null = await Dialog.actionSheet({ title, message, actions: items.map((a) => ({ label: a.label, destructive: a.destructive })) })
  if (i != null && i >= 0 && items[i]) await items[i].run()
}

function seatMenu(name: string, seat: Seat, current: number | undefined): Promise<void> {
  return sheet(`${name}座椅加热`, current != null ? `当前：${HEATER_ZH[current] ?? current}` : undefined,
    HEATER_LEVELS.map((lv: HeaterLevel, i: number) => ({ label: HEATER_ZH[i], run: () => carActions.seatHeater(seat, lv) })))
}

function climateMenu(cl: Msg): Promise<void> {
  const on: boolean | undefined = cl.is_climate_on
  const items: { label: string; run: () => unknown }[] = [
    { label: "打开空调", run: () => carActions.climate(true) },
    { label: "关闭空调", run: () => carActions.climate(false) },
    { label: `设定温度（当前 ${deg(cl.driver_temp_setting)}）`, run: () => carActions.temp() },
    { label: `主驾座椅加热（${cl.seat_heater_left != null ? HEATER_ZH[cl.seat_heater_left] : DASH}）`, run: () => seatMenu("主驾", "FRONT_LEFT", cl.seat_heater_left) },
    { label: `副驾座椅加热（${cl.seat_heater_right != null ? HEATER_ZH[cl.seat_heater_right] : DASH}）`, run: () => seatMenu("副驾", "FRONT_RIGHT", cl.seat_heater_right) },
  ]
  items.push({ label: `后排左座椅加热（${HEATER_ZH[cl.seat_heater_rear_left]??DASH}）`, run: () => seatMenu("后排左", "REAR_LEFT", cl.seat_heater_rear_left) })
  items.push({ label: `后排中座椅加热（${HEATER_ZH[cl.seat_heater_rear_center]??DASH}）`, run: () => seatMenu("后排中", "REAR_CENTER", cl.seat_heater_rear_center) })
  items.push({ label: `后排右座椅加热（${HEATER_ZH[cl.seat_heater_rear_right]??DASH}）`, run: () => seatMenu("后排右", "REAR_RIGHT", cl.seat_heater_rear_right) })
  // 没装方向盘加热时车辆不返回这个字段
  items.push({label:"方向盘加热",run:()=>sheet("方向盘加热","仅支持配备此功能的车型",[{label:"开启",run:()=>carActions.steeringHeater(true)},{label:"关闭",run:()=>carActions.steeringHeater(false)}])})
  const defrostMax: boolean = oneofName(cl.defrost_mode) === "Max"
  items.push({ label: defrostMax ? "关闭最大除霜" : "打开最大除霜", run: () => carActions.defrost(!defrostMax) })
  const keeper: string | null = oneofName(cl.climate_keeper_mode)
  items.push({
    label: `保持空调（${keeper ? KEEPER_ZH[keeper] ?? keeper : DASH}）`,
    run: () => sheet("保持空调", "下车后继续运行空调", [
      { label: "关", run: () => carActions.keeper(KeeperMode.OFF) },
      { label: "保持", run: () => carActions.keeper(KeeperMode.KEEP) },
      { label: "狗模式", run: () => carActions.keeper(KeeperMode.DOG) },
      { label: "露营", run: () => carActions.keeper(KeeperMode.CAMP) },
    ]),
  })
  return sheet("空调与座椅", `车内 ${deg(cl.inside_temp_celsius)} · 车外 ${deg(cl.outside_temp_celsius)}`, items)
}

function chargeMenu(ch: Msg): Promise<void> {
  const st: string | null = oneofName(ch.charging_state)
  const charging: boolean = st === "Charging" || st === "Starting"
  return sheet("充电", st ? `${CHARGING_ZH[st] ?? st}${ch.charger_power != null ? ` · ${ch.charger_power} kW` : ""}` : undefined, [
    { label: "开始充电", run: () => carActions.chargeStart() },
    { label: "停止充电", run: () => carActions.chargeStop() },
    { label: `充电上限（当前 ${ch.charge_limit_soc != null ? ch.charge_limit_soc + "%" : DASH}）`, run: () => carActions.chargeLimit() },
    { label: `充电电流（当前 ${ch.charging_amps ?? ch.charge_current_request ?? DASH} A）`, run: () => carActions.chargeAmps() },
  ])
}


export type ControlGroup="body"|"climate"|"security"|"charge"|"tire"|"advanced"
export const GROUP_TITLES:Record<ControlGroup,string>={body:"车身与连接",climate:"空调与座椅",security:"车门与安全",charge:"充电",tire:"胎压",advanced:"高级设置"}
export const CONTROL_GROUPS=Object.keys(GROUP_TITLES) as ControlGroup[]
export function ControlsPage(p:{onBack:()=>void;onKeys:()=>void;group:ControlGroup;isActive:()=>boolean}):VirtualNode {
 const s=useApp(), paired=s.hasKey&&s.config.paired, ch=paired?s.car.charge??{}:{}, cl=paired?s.car.climate??{}:{}, cs=paired?s.car.closures??{}:{}, md=paired?s.car.media??{}:{}, up=paired?s.car.update??{}:{}
 const ready=s.hasKey&&s.config.paired&&!s.busy&&!s.carLoading
 const c=(key:string)=>displayClosure(s,key)
 const confirmRun=async(title:string,job:()=>unknown)=>{
   if(await Dialog.confirm({title,message:"请确认车辆停稳且周围安全。",confirmLabel:"执行"}))await job()
 }
 const doorNames=[["frontDriverDoor","左前门"],["frontPassengerDoor","右前门"],["rearDriverDoor","左后门"],["rearPassengerDoor","右后门"]] as const
 const stateName=oneofName(ch.charging_state)
 const readCats:Category[]=p.group==="climate"?["climate"]:p.group==="charge"?["charge"]:p.group==="security"||p.group==="body"?["closures","charge"]:p.group==="tire"?["tire"]:p.group==="advanced"?["closures","update"]:["media","mediaDetail",...Object.keys(CATEGORIES).filter(c=>c!=="media"&&c!=="mediaDetail") as Category[]]
 const canPoll=paired&&s.conn==="connected"&&s.status?.vehicleSleepStatus===SleepStatus.AWAKE
 useEffect(()=>{
   if(!canPoll)return
   let active=true
   const tick=()=>{
     const x=getState()
     if(!active||!p.isActive()||x.busy||x.carLoading||x.conn!=="connected"||x.status?.vehicleSleepStatus!==SleepStatus.AWAKE)return
     const cats=readCats.filter(c=>(!x.carTimes[c]||Date.now()-x.carTimes[c]!>30000)&&!(["tire"].includes(c)&&x.carMissing[c]))
     if(cats.length)void refreshCar(cats,false,()=>active&&p.isActive())
   }
   const first=setTimeout(tick,700);const timer=setInterval(tick,45000)
   return()=>{active=false;clearTimeout(first);clearInterval(timer)}
 },[canPoll,p.group])
 const wins=[cs.window_open_driver_front,cs.window_open_passenger_front,cs.window_open_driver_rear,cs.window_open_passenger_rear]
 const winText=wins.some(v=>v===true)?"有车窗打开":wins.every(v=>v===false)?"全部关闭":"未完整读取"
 const sentry=oneofName(cs.sentry_mode_state)
 const limit=cs.speed_limit_mode
 const updateState=oneofName(up.status)
 const updateText=[up.version,updateState?({Installing:"安装中",Scheduled:"已安排",Available:"可更新",DownloadingWifiWait:"等待 Wi-Fi",Downloading:"下载中"} as Record<string,string>)[updateState]??updateState:undefined,typeof up.download_perc==="number"?"下载 "+up.download_perc+"%":undefined,typeof up.install_perc==="number"?"安装 "+up.install_perc+"%":undefined].filter(Boolean).join(" · ")

 const show=(g:ControlGroup)=>p.group===g
 return <List listStyle="insetGrouped" navigationTitle={GROUP_TITLES[p.group]} navigationBarTitleDisplayMode="inline">
   <Section footer={<Text>数据最后读取：{clock(s.carAt)}；不代表所有字段均为实时值。</Text>}>
     {s.carErr?<Text font="caption" foregroundStyle="secondaryLabel">{s.carErr}</Text>:null}
     <LinkRow title="刷新车机数据" detail="可能唤醒车辆" symbol="arrow.clockwise" disabled={!ready} action={()=>confirmRun("刷新数据",async()=>{await refreshBody();await refreshCar(readCats);const err=getState().carErr;if(err)await Dialog.alert({title:"读取失败",message:err})})}/>
   </Section>
   {show("body")?<Section header={<Text>车身与连接</Text>}>
     <LinkRow title="刷新车身状态" symbol="arrow.clockwise" disclosure={false} disabled={!ready} action={refreshBody}/>
     <LinkRow title="唤醒车机" symbol="power" disclosure={false} disabled={!ready} action={()=>confirmRun("唤醒车机",actions.wake)}/>
     <LinkRow title="前备箱" detail={closureLabel(c("frontTrunk"))} symbol="car.front.waves.up" disabled={!ready||!s.live||c("frontTrunk")!==ClosureState.CLOSED} action={actions.frunk}/>
     <LinkRow title="后备箱" symbol="car.rear" detail={closureLabel(c("rearTrunk"))} disabled={!ready||!s.live||![0,1,2].includes(c("rearTrunk")??-1)} action={()=>confirmRun(c("rearTrunk")===ClosureState.CLOSED?"打开后备箱":"关闭后备箱",()=>actions.trunk(c("rearTrunk")))}/>
     <LinkRow title="充电口" symbol="bolt.car" detail={closureLabel(c("chargePort"))} disabled={!ready||!s.live||![0,1,2].includes(c("chargePort")??-1)} action={()=>confirmRun(c("chargePort")===ClosureState.CLOSED?"打开充电口":"关闭充电口",()=>actions.chargePort(c("chargePort")))}/>
   </Section>:null}
   {show("body")?<Section header={<Text>寻车</Text>}>
     <LinkRow title="停车检查" detail="只读车锁与开合状态" symbol="checkmark.shield" disabled={!ready} action={()=>runScene("parking")}/>
     <LinkRow title="闪灯" symbol="lightbulb" disclosure={false} disabled={!ready} action={()=>confirmRun("闪灯",carActions.flash)}/>
     <LinkRow title="鸣笛" symbol="speaker.wave.2" disclosure={false} disabled={!ready} action={carActions.honk}/>
   </Section>:null}
   {show("climate")?<Section header={<Text>空调与座椅</Text>}>
     <Metric title="空调状态" value={cl.is_climate_on===true?"运行中":cl.is_climate_on===false?"已关闭":"待读取"} symbol="fan"/>
     {p.group==="climate"?<LinkRow title="开启空调" symbol="fan.fill" disabled={!ready} action={()=>carActions.climate(true)}/>:null}
     {p.group==="climate"?<LinkRow title="关闭空调" symbol="fan" disabled={!ready} action={()=>carActions.climate(false)}/>:null}
     {p.group==="climate"?<LinkRow title="调节温度" detail={deg(cl.driver_temp_setting)} symbol="thermometer" disabled={!ready} action={carActions.temp}/>:null}
     {p.group==="climate"?([["主驾","FRONT_LEFT","seat_heater_left"],["副驾","FRONT_RIGHT","seat_heater_right"],["后排左","REAR_LEFT","seat_heater_rear_left"],["后排中","REAR_CENTER","seat_heater_rear_center"],["后排右","REAR_RIGHT","seat_heater_rear_right"]] as const).map(([name,seat,field])=><LinkRow key={seat} title={name+"座椅加热"} detail={HEATER_ZH[cl[field]]??"待读取"} symbol="carseat.left.and.heat.waves" disabled={!ready} action={()=>seatMenu(name,seat,cl[field])}/>):null}
     {p.group==="climate"?<LinkRow title="方向盘加热" detail={cl.steering_wheel_heater===true?"已开启":cl.steering_wheel_heater===false?"已关闭":"待读取"} symbol="steeringwheel" disabled={!ready} action={()=>sheet("方向盘加热","仅配备此功能的车型支持",[{label:"开启",run:()=>carActions.steeringHeater(true)},{label:"关闭",run:()=>carActions.steeringHeater(false)}])}/>:null}
     {p.group==="climate"?<LinkRow title="最大除霜" symbol="thermometer.sun" disabled={!ready} action={()=>sheet("最大除霜",undefined,[{label:"开启",run:()=>carActions.defrost(true)},{label:"关闭",run:()=>carActions.defrost(false)}])}/>:null}
     {p.group==="climate"?<LinkRow title="保持空调 / 狗模式 / 露营" detail={KEEPER_ZH[oneofName(cl.climate_keeper_mode)??"Unknown"]} symbol="tent" disabled={!ready} action={()=>sheet("保持空调",undefined,[{label:"关闭",run:()=>carActions.keeper(KeeperMode.OFF)},{label:"保持",run:()=>carActions.keeper(KeeperMode.KEEP)},{label:"狗模式",run:()=>carActions.keeper(KeeperMode.DOG)},{label:"露营",run:()=>carActions.keeper(KeeperMode.CAMP)}])}/>:null}
     <LinkRow title="夏日降温" detail="开启空调，22°C" symbol="snowflake" disabled={!ready} action={()=>runScene("cool")}/>
     <LinkRow title="冬日暖车" detail="开启空调，24°C，主驾低档加热" symbol="sun.max" disabled={!ready} action={()=>runScene("warm")}/>
     <Metric title="设定温度" value={deg(cl.driver_temp_setting)} symbol="thermometer.medium"/>
     <Metric title="车内温度" value={deg(cl.inside_temp_celsius)} symbol="thermometer"/>
     <Metric title="车外温度" value={deg(cl.outside_temp_celsius)} symbol="sun.max"/>
   </Section>:null}
   {show("security")?<Section header={<Text>车门与安全</Text>}>
     <LinkRow title="上锁" symbol="lock.fill" disabled={!ready} action={()=>confirmRun("上锁",actions.lock)}/>
     <LinkRow title="解锁" symbol="lock.open" disabled={!ready} action={()=>confirmRun("解锁",actions.unlock)}/>
     {doorNames.map(([key,name])=><LinkRow key={key} title={"弹开"+name} detail={closureLabel(c(key))} symbol="car.side" disabled={!ready||!s.live||c(key)!==ClosureState.CLOSED} action={()=>confirmRun("弹开"+name,()=>actions.door(key))}/>)}
     <LinkRow title="车窗" detail={winText} symbol="window.vertical.open" disabled={!ready} action={()=>sheet("车窗","车辆须停稳",[{label:"通风",run:()=>carActions.windows("vent")},{label:"关闭",run:()=>carActions.windows("close")}])}/>
     {p.group==="security"?<Metric title="左前 / 右前车窗" value={wins.slice(0,2).map(v=>v===true?"打开":v===false?"关闭":"—").join(" / ")} symbol="window.vertical.open"/>:null}
     {p.group==="security"?<Metric title="左后 / 右后车窗" value={wins.slice(2).map(v=>v===true?"打开":v===false?"关闭":"—").join(" / ")} symbol="window.vertical.open"/>:null}
     <LinkRow title="哨兵模式" detail={sentry==="Off"?"已关闭":sentry&&sentry!=="Unknown"?"已开启 · "+sentry:"待读取"} symbol="shield" disabled={!ready} action={()=>sheet("哨兵模式","开启会增加待机耗电。",[{label:"开启",run:()=>confirmRun("开启哨兵",()=>carActions.sentry(true))},{label:"关闭",run:()=>confirmRun("关闭哨兵",()=>carActions.sentry(false))}])}/>
   </Section>:null}
   {show("charge")?<Section header={<Text>充电</Text>}>
     <Metric title="充电状态" value={stateName?CHARGING_ZH[stateName]??"待读取":"待读取"} symbol="bolt.circle"/>
     {p.group==="charge"?<LinkRow title="开始充电" symbol="bolt.fill" disabled={!ready} action={carActions.chargeStart}/>:null}
     {p.group==="charge"?<LinkRow title="停止充电" symbol="stop.circle" disabled={!ready} action={carActions.chargeStop}/>:null}
     {p.group==="charge"?<LinkRow title="充电上限" detail={fmt(ch.charge_limit_soc,"%")} symbol="battery.100percent" disabled={!ready} action={carActions.chargeLimit}/>:null}
     {p.group==="charge"?<LinkRow title="充电电流" detail={fmt(ch.charging_amps??ch.charge_current_request," A")} symbol="bolt" disabled={!ready} action={carActions.chargeAmps}/>:null}
     {p.group==="charge"?<Metric title="表显续航" value={fmt(typeof ch.battery_range==="number"?ch.battery_range*1.609344:undefined," km")} symbol="speedometer"/>:null}
     {p.group==="charge"?<Metric title="本次充入" value={fmt(ch.charge_energy_added," kWh",1)} symbol="bolt.fill"/>:null}
     {p.group==="charge"?<Metric title="预计充满" value={fmt(ch.minutes_to_full_charge," 分钟")} symbol="clock"/>:null}
     <Metric title="电量" value={fmt(ch.battery_level,"%")} symbol="battery.75percent"/>
     <Metric title="充电功率" value={fmt(ch.charger_power," kW",1)} symbol="bolt.fill"/>
   </Section>:null}
   {show("tire")?<Section header={<Text>胎压 · bar</Text>} footer={<Text>{s.carMissing.tire?"车辆未返回胎压："+s.carMissing.tire:"胎压为车辆返回的采样值，未读取显示 —。"}</Text>}>
     <Metric title="左前 / 右前" value={bar(s.car.tire?.tpms_pressure_fl)+" / "+bar(s.car.tire?.tpms_pressure_fr)} symbol="gauge"/>
     <Metric title="左后 / 右后" value={bar(s.car.tire?.tpms_pressure_rl)+" / "+bar(s.car.tire?.tpms_pressure_rr)} symbol="gauge"/>
     <Metric title="建议前 / 后胎压" value={bar(s.car.tire?.tpms_rcp_front_value)+" / "+bar(s.car.tire?.tpms_rcp_rear_value)} symbol="info.circle"/>
   </Section>:null}
   {show("advanced")?<Section header={<Text>高级设置</Text>}>
     <Metric title="代客模式" value={cs.valet_mode===true?"已开启":cs.valet_mode===false?"已关闭":"待读取"} symbol="person.badge.key"/>
     <Metric title="软件更新" value={updateText||"待读取"} symbol="arrow.down.circle"/>
     {p.group==="advanced"?<LinkRow title="开启代客模式" symbol="person.badge.key" disabled={!ready} action={carActions.valetOn}/>:null}
     {p.group==="advanced"?<LinkRow title="关闭代客模式" symbol="person" disabled={!ready} action={carActions.valetOff}/>:null}
     {p.group==="advanced"?<LinkRow title="重置代客 PIN" symbol="key" disabled={!ready} action={carActions.resetValetPin}/>:null}
     {p.group==="advanced"?<LinkRow title="设置限速值" detail={limit?.current_limit_mph!=null?Math.round(limit.current_limit_mph*1.609344)+" km/h":"待读取"} symbol="speedometer" disabled={!ready} action={carActions.speedLimitSet}/>:null}
     {p.group==="advanced"?<LinkRow title="启用 / 停用限速" detail={limit?.active===true?"已启用":limit?.active===false?"未启用":"待读取"} symbol="speedometer" disabled={!ready} action={()=>sheet("限速","需要车辆限速 PIN",[{label:"启用",run:()=>carActions.speedLimitActivate(true)},{label:"停用",run:()=>carActions.speedLimitActivate(false)}])}/>:null}
     {p.group==="advanced"?<LinkRow title="限速 PIN 管理" symbol="key" disabled={!ready} action={()=>sheet("限速 PIN",undefined,[{label:"清除 PIN",run:carActions.speedLimitClearPin},{label:"车主清除忘记的 PIN",run:carActions.speedLimitClearPinAdmin,destructive:true}])}/>:null}
     {p.group==="advanced"?<LinkRow title="安排软件安装" symbol="calendar" disabled={!ready} action={carActions.updateSchedule}/>:null}
     {p.group==="advanced"?<LinkRow title="取消软件安装" symbol="xmark.circle" disabled={!ready} action={carActions.updateCancel}/>:null}
     {p.group==="advanced"?<LinkRow title="低功耗模式" symbol="leaf" disabled={!ready} action={()=>sheet("低功耗模式",undefined,[{label:"开启",run:()=>carActions.lowPower(true)},{label:"关闭",run:()=>carActions.lowPower(false)}])}/>:null}
     {p.group==="advanced"?<LinkRow title="保持附件供电" symbol="bolt.circle" disabled={!ready} action={()=>sheet("保持附件供电",undefined,[{label:"开启",run:()=>carActions.keepAccessoryPower(true)},{label:"关闭",run:()=>carActions.keepAccessoryPower(false)}])}/>:null}
     <LinkRow title="钥匙与设置" symbol="key" action={p.onKeys}/>
   </Section>:null}
 </List>
}
