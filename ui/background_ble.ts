// Foreground-only registration, as required by Scripting.
import {BACKGROUND_ID,BG_CONFIG,BG_RESULT,SERVICE,RX} from "../core/background_status"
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
 return status + " · 最近读取 " + new Date(result.at).toLocaleTimeString() + " · " + fields.join("、")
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
 Storage.remove(BG_CONFIG);Storage.remove(BG_RESULT)
}
