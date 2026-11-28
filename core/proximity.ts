// Foreground proximity experiment. Fail closed on missed samples, uncertain
// state or a new connection. Never infer departure from disconnection.
import {ClosureState,LockState,UserPresence} from "./proto_consts"
export type Motion="near"|"far"
export type ProximityState={zone:Motion|null;candidate:Motion|null;count:number;at:number}
export const initialProximity=():ProximityState=>({zone:null,candidate:null,count:0,at:0})
export function observeProximity(prev:ProximityState,rssi:number|null,at:number,near:number,far:number):{state:ProximityState;transition:Motion|null}{
 if(rssi==null||!Number.isFinite(rssi)||rssi>=0||rssi< -120||!Number.isFinite(near)||!Number.isFinite(far)||near-far<15)return {state:initialProximity(),transition:null}
 if(prev.at&&(at-prev.at>7000||at<=prev.at))prev=initialProximity()
 const z=rssi>=near?"near":rssi<=far?"far":null
 if(!z)return {state:{...prev,candidate:null,count:0,at},transition:null}
 const count=prev.candidate===z?prev.count+1:1
 if(count<4)return {state:{...prev,candidate:z,count,at},transition:null}
 return {state:{zone:z,candidate:z,count:4,at},transition:prev.zone&&prev.zone!==z?z:null}
}
export function safeProximityCommand(m:Motion,body:any,drive:any):"lock"|"unlock"|null{
 // Explicit park and no occupant required. Don't infer from a missing lock or
 // body group; VCSEC protobuf omits zero-valued fields within a valid group.
 if(body?.userPresence!==UserPresence.NOT_PRESENT||!body.closureStatuses)return null
 const gear=drive?.shift_state
 if(!(gear?.type==="P"||gear?.P!=null))return null
 if(typeof drive.speed==="number"&&drive.speed!==0||typeof drive.speed_float==="number"&&drive.speed_float!==0)return null
 if(["frontDriverDoor","frontPassengerDoor","rearDriverDoor","rearPassengerDoor","frontTrunk","rearTrunk","chargePort"].some(k=>(body.closureStatuses[k]??ClosureState.CLOSED)!==ClosureState.CLOSED))return null
 if(m==="near"&&body.vehicleLockState===LockState.LOCKED)return "unlock"
 if(m==="far"&&body.vehicleLockState===LockState.UNLOCKED)return "lock"
 return null
}
