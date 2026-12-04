// Foreground-only registration, as required by Scripting.
import {BACKGROUND_ID,BG_CONFIG,BG_LAST_READ,BG_RESULT,BG_WIDGET_REQUEST,SERVICE,RX} from "../core/background_status"
import { BG_SIGNAL, type BackgroundSignal } from "../core/background_signal"
import { loadSnapshot } from "../core/widget_cmds"
import { loadCarSnapshot } from "../core/car_snapshot"
import { readingTime } from "../core/widget_freshness"
import {loadConfig} from "../core/keys_lite"
export async function backgroundStatus():Promise<string>{
 if(typeof BluetoothBackground==="undefined")return "当前版本不支持"
 const t=await BluetoothBackground.get(BACKGROUND_ID)
 if(!t)return "未注册"
 const result=Storage.get<{state:string;at:number;vin?:string;fields?:string[];detail?:string}>(BG_RESULT)
 const c=loadConfig()
 const status = t.enabled === false ? "已停用" : "已注册"
 if (result?.vin !== c.vin) return status
 if (result.state !== "read") return status + " · 上次读取失败"
 const fields = ["车身"]
 if (result.fields?.includes("location")) fields.push("位置")
 if (result.fields?.includes("charge")) fields.push("电量")
 if (result.fields?.includes("drive")) fields.push("里程")
 return status + " · 最近读取 " + readingTime(result.at) + " · " + fields.join("、")
}

export function backgroundSignalStatus(): string {
  const config = loadConfig()
  const signal = Storage.get<BackgroundSignal>(BG_SIGNAL)
  if (!config.paired || !signal || signal.vin !== config.vin || signal.pairedAt !== config.pairedAt) return "等待后台蓝牙运行"
  const sample = signal.sample
  const latest = sample ? `${sample.dbm} dBm · ${readingTime(sample.at)}` : ""
  if (signal.state === "read" && latest) return latest
  const reason = signal.state === "unsupported" ? "此版本后台接口未提供信号读数"
    : signal.state === "timeout" ? "本次读取超时" : "本次未取得有效信号"
  return latest ? `${latest} · ${reason}` : reason
}

export function widgetRefreshDiagnostics(): string {
  const config = loadConfig()
  if (!config.paired || !config.vin) return "请先配对车辆。"
  type Stamp = { vin: string; pairedAt?: number; at: number; requested?: boolean }
  const current = (key: string): Stamp | null => {
    const value = Storage.get<Stamp>(key)
    return value?.vin === config.vin && value.pairedAt === config.pairedAt ? value : null
  }
  const lastRead = current(BG_LAST_READ)
  const lastRequest = current(BG_WIDGET_REQUEST)
  const request = lastRequest ? (lastRequest.requested ? "已请求" : "请求未成功") + " · " + readingTime(lastRequest.at) : "未记录"
  return [
    `后台最近成功读取车身  ${readingTime(lastRead?.at)}`,
    `本机车身缓存  ${readingTime(loadSnapshot()?.at)}`,
    `本机仪表盘缓存  ${readingTime(loadCarSnapshot(config.vin)?.at)}`,
    `最近后台刷新请求  ${request}`,
    "",
    "把本机缓存时间与小组件上显示的时间对照。缓存较新，表示小组件尚未显示这份数据。实际刷新时间由 iOS 决定。",
  ].join("\n")
}
export async function registerBackground(){
 if(typeof BluetoothBackground==="undefined")throw Error("请更新 Scripting 至支持后台蓝牙的版本")
 const c=loadConfig()
 if(!c.paired||!c.vin||!c.localName)throw Error("请先完成车辆配对")
 const previous = Storage.get<{vin:string;localName:string}>(BG_CONFIG)
 if (!Storage.set(BG_CONFIG, {vin:c.vin,localName:c.localName})) throw Error("无法保存后台蓝牙配置")
 try{
  const task=await BluetoothBackground.register({id:BACKGROUND_ID,target:{serviceUUIDs:[SERVICE],localName:c.localName},subscriptions:[RX]})
  return String(task.state??"已注册")
 }catch(e){
  if (previous) Storage.set(BG_CONFIG, previous)
  else Storage.remove(BG_CONFIG)
  throw e
 }
}
export async function stopBackground(){
 if(typeof BluetoothBackground!=="undefined"&&await BluetoothBackground.get(BACKGROUND_ID))await BluetoothBackground.unregister(BACKGROUND_ID)
 for (const key of [BG_CONFIG, BG_RESULT, BG_SIGNAL, BG_LAST_READ, BG_WIDGET_REQUEST]) Storage.remove(key)
}
