// Tesla Key Pro background BLE entry. Scripting schedules finite event handlers.
import {BACKGROUND_ID,BG_CONFIG,BG_RESULT,TX,RX,StatusFrames,statusRequest,parseStatusReply} from "./core/background_status"
import {loadSnapshot,saveSnapshot,nextSelective} from "./core/widget_cmds"
BluetoothBackground.handleEvents(async (event,context)=>{
 if(event.taskId!==BACKGROUND_ID)return
 if(event.type==="gap"||event.type==="disconnected"){
  await context.checkpoint.write({state:event.type,at:Date.now()});return
 }
 if(event.type!=="ready")return
 const at=Date.now()
 let target:{vin:string;localName:string}|null=null
 try{
  if(typeof Storage==="undefined")throw Error("后台环境未提供共享存储")
  target=Storage.get<{vin:string;localName:string}>(BG_CONFIG)
  const config=Storage.get<{vin:string;localName:string;paired:boolean;peripheralId?:string}>("tesla_key.config.v1")
  if(!target||!config?.paired||!config.vin||target.vin!==config.vin||target.localName!==config.localName)throw Error("车辆配置已变化，请重新注册")
  const session=context.session,state=await session.getState()
  if(config.peripheralId&&state.peripheralId!==config.peripheralId)throw Error("蓝牙设备与已配对车辆不一致")
  const uuid=crypto.getRandomValues(new Uint8Array(16)),addr=crypto.getRandomValues(new Uint8Array(16))
  const frame=statusRequest(uuid,addr),rx=new StatusFrames()
  let cursor=state.lastSequence
  const max=await session.maxWriteValueLength("withoutResponse"),block=Math.min(1024,Math.max(1,Math.floor(max||20)))
  const deadline=Date.now()+6500
  for(let i=0;i<frame.length;i+=block){
   const data=Data.fromUint8Array(frame.slice(i,i+block));if(!data)throw Error("无法构造蓝牙数据")
   await session.writeValue(TX,data,"withResponse",{timeoutMs:1500})
  }
  for(let i=0;i<20&&Date.now()<deadline;i++){
   const reply=await session.receiveValue({characteristic:RX,afterSequence:cursor,timeoutMs:Math.min(2000,Math.max(1,deadline-Date.now()))})
   if(!reply)break
   cursor=reply.sequence
   if(reply.sessionEpoch!==event.sessionEpoch)break
   for(const msg of rx.push(reply.value.toUint8Array())){
    const status=parseStatusReply(msg,uuid,addr);if(!status)continue
    const current=Storage.get<{vin:string;paired:boolean}>("tesla_key.config.v1")
    if(!current?.paired||current.vin!==target.vin)throw Error("车辆配置已变化")
    const previous=loadSnapshot(),time=Date.now()
    if(!previous||previous.at<=at)saveSnapshot({vin:target.vin,status,at:time,selective:nextSelective(previous?.selective===true,null,false,status.vehicleLockState)})
    const result={state:"read",at:time,vin:target.vin}
    Storage.set(BG_RESULT,result)
    await context.checkpoint.write(result)
    try{if(typeof Widget!=="undefined")Widget.reloadAll()}catch(_){}
    return
   }
  }
  throw Error("未收到匹配的车身状态回包")
 }catch(e:any){
  const result={state:"error",at:Date.now(),vin:target?.vin,error:String(e?.message??e)}
  try{if(typeof Storage!=="undefined")Storage.set(BG_RESULT,result)}catch(_){}
  await context.checkpoint.write(result)
 }
})
