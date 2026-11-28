import { bodyClosure, bodyLock, closureLabel, isLockedState, type BodyStatus } from "./widget_cmds"
import { LockState } from "./proto_consts"
// 纯数据：只允许明确的舒适性指令，不提供任意命令或后台自动解锁。
export type SceneId = "cool" | "warm" | "climate_off" | "flash" | "parking"
export type SceneStep = { kind: "climate"; on: boolean } | { kind: "temp"; value: number } | { kind: "seat"; level: "LOW" | "OFF" } | { kind: "flash" }
export interface Scene { id: SceneId; title: string; detail: string; steps: SceneStep[] }
export const SCENES: Scene[] = [
  { id:"cool", title:"夏日降温", detail:"开启空调，双区设为 22°C", steps:[{kind:"climate",on:true},{kind:"temp",value:22}] },
  { id:"warm", title:"冬日暖车", detail:"开启空调，双区设为 24°C，主驾座椅低档加热", steps:[{kind:"climate",on:true},{kind:"temp",value:24},{kind:"seat",level:"LOW"}] },
  { id:"climate_off", title:"关闭空调", detail:"关闭空调（不修改哨兵或充电设置）", steps:[{kind:"climate",on:false}] },
  { id:"flash", title:"闪灯寻车", detail:"让车辆闪灯，请确认车辆停稳", steps:[{kind:"flash"}] },
  { id:"parking", title:"停车检查", detail:"重新读取车锁、四门、前后备箱和充电口；仅检查，不执行开合", steps:[] },
]
export function findScene(id: unknown): Scene | undefined {
  return typeof id === "string" ? SCENES.find(s => s.id === id) : undefined
}
export async function executeSteps(steps: readonly SceneStep[], send:(step:SceneStep)=>Promise<unknown>, canContinue:()=>boolean):Promise<number> {
  let done=0
  for (const step of steps) {
    if (!canContinue()) throw new Error("场景已停止，未继续发送后续指令")
    await send(step)
    done++
  }
  return done
}
export function parkingReport(status:BodyStatus,selective=false):string {
  const l=bodyLock(status)
  const lock=l==null?"待读取":selective||l===LockState.SELECTIVE_UNLOCKED?"未上锁 · 部分解锁":isLockedState(l)?"已上锁":"未上锁"
  const parts = [["左前门","frontDriverDoor"],["右前门","frontPassengerDoor"],["左后门","rearDriverDoor"],["右后门","rearPassengerDoor"],["前备箱","frontTrunk"],["后备箱","rearTrunk"],["充电口","chargePort"]]
  return ["车锁："+lock,...parts.map(([name,key])=>name+"："+closureLabel(bodyClosure(status,key)))].join("\n")
}
