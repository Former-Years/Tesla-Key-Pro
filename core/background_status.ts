// Tesla Key Pro: read-only VCSEC background status transport.
// No signing, key access, wake, or control command is implemented here.
import {encode,decode,Types} from "./pb_lite"
import {Domain,InfoRequest} from "./proto_consts"
import {hasBodyStatus,type BodyStatus} from "./widget_cmds"
export const BACKGROUND_ID="tesla-key-body"
export const SERVICE="00000211-B2D1-43F0-9B88-960CEBF8B91E"
export const TX={serviceUUID:SERVICE,characteristicUUID:"00000212-B2D1-43F0-9B88-960CEBF8B91E"}
export const RX={serviceUUID:SERVICE,characteristicUUID:"00000213-B2D1-43F0-9B88-960CEBF8B91E"}
export const BG_CONFIG="tesla_key.background.target.v1"
export const BG_RESULT="tesla_key.background.result.v1"
export const BG_LAST_READ="tesla_key.background.last_read.v1"
export const BG_WIDGET_REQUEST="tesla_key.background.widget_request.v1"
function same(a:Uint8Array|undefined,b:Uint8Array){return !!a&&a.length===b.length&&b.every((v,i)=>a[i]===v)}
export function statusRequest(uuid:Uint8Array,addr:Uint8Array):Uint8Array{
 const payload=encode(Types.UnsignedMessage,{InformationRequest:{informationRequestType:InfoRequest.GET_STATUS}})
 const msg=encode(Types.RoutableMessage,{to_destination:{domain:Domain.VCSEC},from_destination:{routing_address:addr},uuid,protobuf_message_as_bytes:payload})
 const frame=new Uint8Array(msg.length+2);frame[0]=msg.length>>8;frame[1]=msg.length&255;frame.set(msg,2);return frame
}
export class StatusFrames{
 private buf=new Uint8Array(0)
 push(chunk:Uint8Array):Uint8Array[]{
  if(chunk.length+this.buf.length>8192){this.buf=new Uint8Array(0);throw Error("BLE frame buffer overflow")}
  const data=new Uint8Array(this.buf.length+chunk.length);data.set(this.buf);data.set(chunk,this.buf.length)
  const out:Uint8Array[]=[];let i=0
  while(data.length-i>=2){const n=(data[i]<<8)|data[i+1];if(n===0||n>1024){this.buf=new Uint8Array(0);throw Error("Invalid BLE frame")}if(data.length-i<n+2)break;out.push(data.slice(i+2,i+2+n));i+=n+2}
  this.buf=data.slice(i);return out
 }
}
export function parseStatusReply(frame:Uint8Array,uuid:Uint8Array,addr:Uint8Array):BodyStatus|null{
 const m=decode<any>(Types.RoutableMessage,frame)
 if(m.from_destination?.domain!==Domain.VCSEC||!same(m.request_uuid,uuid)||!same(m.to_destination?.routing_address,addr))return null
 if(m.signature_data||m.signedMessageStatus?.signed_message_fault||!m.protobuf_message_as_bytes)return null
 const s=decode<any>(Types.FromVCSECMessage,m.protobuf_message_as_bytes)
 return !s.nominalError&&hasBodyStatus(s.vehicleStatus)?s.vehicleStatus:null
}
