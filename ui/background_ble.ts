// Foreground-only registration, as required by Scripting.
import {BACKGROUND_ID,BG_CONFIG,BG_RESULT,SERVICE,RX} from "../core/background_status"
import {loadConfig} from "../core/keys_lite"
export async function backgroundStatus():Promise<string>{
 if(typeof BluetoothBackground==="undefined")return "当前版本不支持"
 const t=await BluetoothBackground.get(BACKGROUND_ID)
 if(!t)return "未注册"
 const result=Storage.get<{state:string;at:number;vin?:string;error?:string}>(BG_RESULT)
 const c=loadConfig()
 return (t.enabled===false?"已停用":"已注册")+(result?.vin===c.vin?(result.state==="read"?" · 最近读取 "+new Date(result.at).toLocaleTimeString():" · 上次读取失败"):"")
}
export async function registerBackground(){
 if(typeof BluetoothBackground==="undefined")throw Error("请更新 Scripting 至支持后台蓝牙的版本")
 const c=loadConfig()
 if(!c.paired||!c.vin||!c.localName)throw Error("请先完成车辆配对")
 Storage.set(BG_CONFIG,{vin:c.vin,localName:c.localName})
 try{
  const task=await BluetoothBackground.register({id:BACKGROUND_ID,target:{serviceUUIDs:[SERVICE],localName:c.localName},subscriptions:[RX]})
  return String(task.state??"已注册")
 }catch(e){Storage.remove(BG_CONFIG);throw e}
}
export async function stopBackground(){
 if(typeof BluetoothBackground!=="undefined"&&await BluetoothBackground.get(BACKGROUND_ID))await BluetoothBackground.unregister(BACKGROUND_ID)
 Storage.remove(BG_CONFIG);Storage.remove(BG_RESULT)
}
