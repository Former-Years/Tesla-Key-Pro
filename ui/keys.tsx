import { armProximity, disarmProximity } from "./store"
import { backgroundStatus, registerBackground, stopBackground } from "./background_ble"
// Modified for Tesla Key Pro 1.0; thanks to alexcz-a11y (https://github.com/alexcz-a11y/tesla-key-scripting). Apache-2.0; see LICENSE and NOTICE.
import { DISPLAY_VERSION, UPSTREAM_URL, PROTOCOL_URL } from "../core/release"
// 原生 iOS 设置：配对状态、钥匙列表、调试日志、VIN、重新配对、删除本机钥匙
// 靠近自动（M6）与车机电源选项（M7）尚未实现，只显示入口说明
import { Button, HStack, Image, List, Section, Spacer, Text, VStack, useEffect, useState, VirtualNode, Widget } from "scripting"
import { describeError } from "../core/errors"
import { createPrivateKey, deletePrivateKey, getPublicKey, hasPrivateKey, setVin, VehicleConfig } from "../core/keystore"
import { hex } from "../core/bytes"
import { KeyRole } from "../core/proto"
import { describeKey } from "../client/vehicle"
import { pairKey } from "../client/pairing"
import { AppState, carActions, client, reloadKeyInfo, run, updateConfig, useApp } from "./store"
import { Metric, LinkRow, fmt } from "./native"

/** 车辆不回报这两项的当前状态，只能直接选开或关 */
async function powerMenu(title: string, apply: (on: boolean) => Promise<void>): Promise<void> {
  const i: number | null = await Dialog.actionSheet({ title, message: "车辆不提供当前状态，请直接选择", actions: [{ label: "开启" }, { label: "关闭" }] })
  if (i === 0) await apply(true)
  else if (i === 1) await apply(false)
}

export function KeysPage(p: { onBack: () => void; onDebug: () => void }): VirtualNode {
  const s: AppState = useApp()
  const [keyCount, setKeyCount] = useState<number | null>(null)
  const [bg,setBg]=useState("读取中")
  const [bgBusy,setBgBusy]=useState(false)
  const readBg=()=>backgroundStatus().then(setBg).catch(()=>setBg("读取失败"))
  useEffect(()=>{void readBg()},[])
  const manageBg=async()=>{
    if(bgBusy)return
    const i=await Dialog.actionSheet({title:"后台蓝牙",message:"后台读取车身状态，车机已唤醒时也尝试读取位置、电量和里程。运行时机由 iOS 决定。",actions:[{label:"注册 / 更新后台任务"},{label:"停用并解除注册"},{label:"刷新任务状态"}]})
    if(i==null)return
    setBgBusy(true)
    try{if(i===0){await registerBackground();await Dialog.alert({title:"注册完成",message:"可在 Scripting → 更多 → 后台蓝牙查看任务。实际连接与读取需实车验证。"})}else if(i===1)await stopBackground();await readBg()}catch(e:any){await Dialog.alert({title:"后台蓝牙",message:describeError(e)})}finally{setBgBusy(false)}
  }
  const [progress, setProgress] = useState<string | null>(null)

  useEffect(() => {
    reloadKeyInfo()
  }, [])

  const listKeys = (): void => void run("listKeys", async () => {
    const keys = await client.listKeys()
    setKeyCount(keys.length)
    const mine: Uint8Array | null = getPublicKey()
    const mineHex: string | null = mine ? hex(mine) : null
    const me = keys.find((k) => mineHex != null && k.publicKey?.PublicKeyRaw != null && hex(k.publicKey.PublicKeyRaw) === mineHex)
    if (me) updateConfig({ keySlot: me.slot ?? 0, paired: true })
    await Dialog.alert({ title: `车辆钥匙 · ${keys.length} 把`, message: keys.map((k) => describeKey(k, mine)).join("\n") || "列表为空" })
  })

  /** 填写 / 修改 VIN：换了车会清掉配对状态和会话缓存（setVin），并断开当前连接 */
  const editVin = async (): Promise<boolean> => {
    const input: string | null = await Dialog.prompt({
      title: "车辆 VIN",
      message: "17 位，在车机「控制 → 软件」或行驶证上可以看到",
      defaultValue: s.config.vin,
      placeholder: "例如 LRW…",
    })
    if (input == null) return false
    try {
      const before: string = s.config.vin
      const c: VehicleConfig = await setVin(input)
      if (c.vin !== before) {await stopBackground().catch(()=>undefined);await client.transport.disconnect().catch(() => undefined)}
      updateConfig(c)
      return true
    } catch (e: any) {
      await Dialog.alert({ title: "VIN 无效", message: describeError(e) })
      return false
    }
  }

  const pair = async (): Promise<void> => {
    if (!s.config.vin && !(await editVin())) return
    const ok: boolean = await Dialog.confirm({
      title: "配对本机钥匙",
      message: "请确认：人在车里、钥匙卡在手边。点确定后发送配对请求，然后在中控刷卡，并在车机屏幕上确认。最多等待 2 分钟。",
    })
    if (!ok) return
    if (!hasPrivateKey()) createPrivateKey()
    client.reloadKey()
    const pub: Uint8Array | null = getPublicKey()
    if (!pub) return
    const done: boolean = await run("pair", () => pairKey(client, pub, { role: KeyRole.OWNER, onProgress: (l: string) => setProgress(l) }))
    setProgress(null)
    reloadKeyInfo()
    if (done) await Dialog.alert({ title: "配对完成", message: "本机钥匙已在车辆钥匙列表中。" })
  }

  const remove = async (): Promise<void> => {
    const ok: boolean = await Dialog.confirm({
      title: "删除本机钥匙",
      message: "会从这台手机删除私钥，之后无法再用本机控车，需要重新配对。车辆钥匙列表里的这把钥匙不会自动删除，请在车机「锁」→ 钥匙列表里手动删除。",
      confirmLabel: "删除",
    })
    if (!ok) return
    await stopBackground().catch(()=>undefined)
    deletePrivateKey()
    updateConfig({ keySlot: undefined })
    client.reloadKey()
    reloadKeyInfo()
  }

  const vinMenu = async (): Promise<void> => {
    if (!s.config.vin) {
      await editVin()
      return
    }
    const i: number | null = await Dialog.actionSheet({ title: `VIN ${s.config.vin}`, actions: [{ label: "拷贝" }, { label: "修改" }] })
    if (i === 0) {
      await Pasteboard.setString(s.config.vin)
      await Dialog.alert({ message: `已拷贝 VIN ${s.config.vin}` })
    } else if (i === 1) await editVin()
  }


  const idle = s.busy == null && !s.carLoading
  const ready = s.hasKey && s.config.paired && idle
  const paired = s.hasKey && s.config.paired
  return <List listStyle="insetGrouped" navigationTitle="设置" navigationBarTitleDisplayMode="large">
    <Section>
      <HStack spacing={14} padding={{top:8,bottom:8}}>
        <Image systemName={paired ? "key.fill" : "key"} foregroundStyle={paired ? "#30B96A" : "#007AFF"} font="largeTitle" frame={{width:44}}/>
        <VStack alignment="leading" spacing={5}>
          <Text font="title2" fontWeight="semibold">{paired?"蓝牙钥匙已配对":s.hasKey?"蓝牙钥匙未配对":"尚未添加钥匙"}</Text>
          <Text font="subheadline" foregroundStyle="secondaryLabel">Model Y · {s.conn==="connected"?"已连接":"未连接"}</Text>
          {progress?<Text font="caption" foregroundStyle="secondaryLabel">{progress}</Text>:null}
        </VStack><Spacer/>
      </HStack>
      <Metric title="本机钥匙槽位" value={s.hasKey&&s.config.keySlot!=null?String(s.config.keySlot):"—"} symbol="number"/>
      <Metric title="本机钥匙标识" value={s.keyId??"—"} symbol="key"/>
      <Metric title="蓝牙信号" value={fmt(s.rssi," dBm")} symbol="antenna.radiowaves.left.and.right"/>
    </Section>
    <Section header={<Text>车辆</Text>}>
      <LinkRow title="车辆 VIN" detail={s.config.vin? s.config.vin.slice(0,4)+"•••••••••"+s.config.vin.slice(-4):"未填写"} symbol="car" action={vinMenu} disabled={!idle}/>
      <LinkRow title="车辆钥匙列表" detail={keyCount==null?"连接后读取":keyCount+" 把钥匙"} symbol="list.bullet" action={listKeys} disabled={!idle||!s.hasKey}/>
    </Section>
    <Section header={<Text>钥匙管理</Text>} footer={<Text>私钥保存在本机钥匙串中。配对需在车辆内使用实体钥匙卡确认。</Text>}>
      <LinkRow title={paired?"重新配对":"配对本机钥匙"} symbol="key.radiowaves.forward" action={()=>pair().catch((e:any)=>Dialog.alert({message:describeError(e)}))} disabled={!idle}/>
      <Button buttonStyle="plain" disabled={!idle||!s.hasKey} action={()=>void remove().catch((e:any)=>Dialog.alert({message:describeError(e)}))}>
        <HStack spacing={12}><Image systemName="trash" foregroundStyle="#FF3B30" frame={{width:28}}/><Text foregroundStyle="#FF3B30">删除本机钥匙</Text><Spacer/></HStack>
      </Button>
    </Section>
    <Section header={<Text>电源管理</Text>} footer={<Text>车辆不回报这两项的当前状态，操作时需明确选择开启或关闭。</Text>}>
      <LinkRow title="低功耗模式" symbol="leaf" action={()=>powerMenu("低功耗模式",carActions.lowPower)} disabled={!ready}/>
      <LinkRow title="保持附件供电" symbol="bolt.circle" action={()=>powerMenu("保持附件供电",carActions.keepAccessoryPower)} disabled={!ready}/>
    </Section>
    <Section header={<Text>后台蓝牙</Text>} footer={<Text>由 iOS 调度后台读取。车机已唤醒时尝试更新位置与车况。更新脚本后请重新注册。</Text>}>
      <LinkRow title="后台蓝牙" detail={bgBusy?"处理中…":bg} symbol="antenna.radiowaves.left.and.right" action={manageBg} disabled={bgBusy||!idle}/>
    </Section>
    <Section header={<Text>自动门锁 · 前台试验</Text>} footer={<Text>仅当前脚本前台运行时有效。启用后需观察到连续信号跨区变化；车辆须明确在 P 挡、无人且开合件关闭。断连、退到后台或指令异常时暂停。不能替代官方手机钥匙。</Text>}>
      <LinkRow title="靠近自动解锁" detail={s.config.autoUnlock?"已选用":"关闭"} symbol="lock.open" action={async()=>{if(!s.config.autoUnlock&&!await Dialog.confirm({title:"开启靠近自动解锁",message:"蓝牙信号不能精确证明距离。仅在安全停车环境测试，不作为日常唯一钥匙。开启后还需启动本次试验。"}))return;disarmProximity();updateConfig({autoUnlock:!s.config.autoUnlock})}} disabled={!ready}/>
      <LinkRow title="离开自动上锁" detail={s.config.autoLock?"已选用":"关闭"} symbol="lock" action={async()=>{if(!s.config.autoLock&&!await Dialog.confirm({title:"开启离开自动上锁",message:"仅当前台保持连接且确认停车无人时尝试，断开连接不会触发。离车请确认实际锁车结果。"}))return;disarmProximity();updateConfig({autoLock:!s.config.autoLock})}} disabled={!ready}/>
      <LinkRow title="启动本次自动门锁试验" detail="前台运行 · 每次手动开启" symbol="play.circle" action={async()=>{if(!s.config.autoLock&&!s.config.autoUnlock){await Dialog.alert({message:"请先选用自动锁车或解锁"});return}if(await Dialog.confirm({title:"启动本次试验",message:"返回首页并保持前台运行。首次信号只建立基线，不触发门锁；需近期已读取行驶状态。"})){armProximity()}}} disabled={!ready||s.conn!=="connected"}/>
      <LinkRow title="停止自动门锁试验" symbol="stop.circle" action={()=>{disarmProximity();return Dialog.alert({message:"已停止"})}}/>
      <Metric title="靠近信号阈值" value={fmt(s.config.unlockRssi," dBm")} symbol="antenna.radiowaves.left.and.right"/>
      <Metric title="离开信号阈值" value={fmt(s.config.leaveRssi," dBm")} symbol="antenna.radiowaves.left.and.right"/>
    </Section>
    <Section header={<Text>小组件与快捷操作</Text>}>
      <LinkRow title="小组件使用说明" detail="线框控车、四门控制、车辆仪表盘" symbol="square.grid.2x2" action={()=>Dialog.alert({title:"小组件参数",message:"小号：lock、door_fl、door_fr、door_rl、door_rr、frunk、trunk、charge。\n中号：填 door 可分别弹开四扇车门。\n中/大号：留空即可使用线框控车布局，也兼容 classic。\ndashboard：车辆数据。\n控制中心：固定上锁。小组件仅显示本机缓存，不主动唤醒车辆。"})}/>
      <LinkRow title="刷新小组件显示" detail="只刷新本机缓存" symbol="arrow.clockwise" action={()=>Widget.reloadAll()}/>
    </Section>
    <Section header={<Text>诊断与关于</Text>}>
      <LinkRow title="调试与运行日志" detail="连接诊断、协议测试、小组件日志" symbol="stethoscope" action={p.onDebug}/>
      <Metric title="版本" value={DISPLAY_VERSION} symbol="info.circle"/>
    </Section>
    <Section header={<Text>感谢</Text>}>
      <LinkRow title="Tesla Key" detail="alexcz-a11y" symbol="heart" action={()=>Safari.openURL(UPSTREAM_URL)}/>
      <LinkRow title="vehicle-command" symbol="heart" action={()=>Safari.openURL(PROTOCOL_URL)}/>
    </Section>
  </List>
}
