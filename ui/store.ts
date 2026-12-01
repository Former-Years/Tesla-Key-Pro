// Modified for Tesla Key Pro 1.0; thanks to alexcz-a11y (https://github.com/alexcz-a11y/tesla-key-scripting). Apache-2.0; see LICENSE and NOTICE.
// 界面状态：单例车辆客户端 + 连接 / 状态推送 / RSSI / 进行中的指令，各页面通过 useApp() 订阅
import { useEffect, useState, Widget } from "scripting"
import { sleep } from "../core/bytes"
import { describeError, TeslaError } from "../core/errors"
import { getPublicKeyId, hasPrivateKey, loadConfig, saveConfig, VehicleConfig } from "../core/keystore"
import { log } from "../core/log"
import { ClosureState, LockState, SleepStatus } from "../core/proto"
import { ConnState } from "../core/transport_ble"
import { DoorKey, VehicleClient } from "../client/vehicle"
import { VehicleStatus } from "../client/vcsec"
import { Act, CATEGORIES, Category, HeaterLevel, isValidPin, Seat } from "../client/infotainment"
import { Msg } from "../client/dispatcher"
import { record } from "./history_store"
import { loadCarSnapshot, ST_CAR, type CarData } from "../core/car_snapshot"
import { vehicleSample } from "../core/vehicle_samples"
import { readDrivingStatus, type DrivingStatus } from "../core/driving_status"
import { canLockEmptyVehicle, canUnlockVehicle, hasApproach, hasDeparture, initialApproachSignal, initialAwayLockSignal, isApproachSignal, isDepartureSignal, isParked, observeApproachSignal, observeAwayLockSignal } from "../core/away_lock"
import { isRecentVehicleFix, readVehiclePositionFix, type PositionFix } from "../core/parking_position"
import { executeSteps, findScene, parkingReport, SceneStep } from "../core/scenes"
import { hasBodyStatus, bodyClosure, bodyLock, resolvedClosure, closureOpen, checkedClosureRequest, COMMAND_ZH, isDoorCommand, isLockedState, isWidgetCommand, loadSnapshot as loadBodySnapshot, nextSelective, saveSnapshot, waitForTarget, WIDGET_DOORS, WidgetCommand } from "../core/widget_cmds"

const RSSI_INTERVAL_MS: number = 3000
const AUTO_LOCK_ATTEMPT_MS = 10000
const WIDGET_CLOSURES = [...Object.values(WIDGET_DOORS), "frontTrunk", "rearTrunk", "chargePort"]
/** 单条指令（含连接、唤醒车机）的总时限 */
const RUN_LIMIT_MS: number = 120000

export const client: VehicleClient = new VehicleClient()

export interface AppState {
  conn: ConnState
  connErr: string | null
  rssi: number | null
  status: VehicleStatus | null
  /** 状态时间（毫秒）；live=false 时是上次保存的快照 */
  statusAt: number | null
  live: boolean
  /** 正在执行的指令 key（同一时间只跑一个） */
  busy: string | null
  /** 整车上锁时弹开了单门：车辆此时报 UNLOCKED，但其余门仍锁着 */
  selective: boolean
  keyId: string | null
  hasKey: boolean
  config: VehicleConfig
  /** 成功 / 失败计数，用来触发触感反馈 */
  okCount: number
  errCount: number
  /** 车机（Infotainment）状态，按 GetVehicleData 分类；carLive=false 时是上次保存的快照 */
  car: CarData
  carAt: number | null
  carTimes: Partial<Record<Category,number>>
  carLive: boolean
  carLoading: boolean
  carErr: string | null
  /** 本次读取失败的分类及原因（例如本车不回复胎压） */
  carMissing: Partial<Record<Category, string>>
  driving: DrivingStatus | null
}

function loadSnapshot(): { status: VehicleStatus; at: number; selective?: boolean } | null {
  return loadBodySnapshot<VehicleStatus>()
}

const snap = loadSnapshot()
const config = loadConfig()
const carSnap = loadCarSnapshot(config.vin)
let state: AppState = {
  conn: "idle",
  connErr: null,
  rssi: null,
  status: snap?.status ?? null,
  statusAt: snap?.at ?? null,
  live: false,
  busy: null,
  selective: snap?.selective ?? false,
  keyId: null,
  hasKey: hasPrivateKey(),
  config,
  okCount: 0,
  errCount: 0,
  car: carSnap?.car ?? {},
  carAt: carSnap?.at ?? null,
  carTimes: carSnap?.times ?? {},
  carLive: false,
  carLoading: false,
  carErr: null,
  carMissing: {},
  driving: null,
}

const listeners: Set<() => void> = new Set()
const pushListeners: Set<(s: VehicleStatus) => void> = new Set()

function set(patch: Partial<AppState>): void {
  if(Object.keys(patch).every(k=>Object.is(state[k as keyof AppState],patch[k as keyof AppState])))return
  state = { ...state, ...patch }
  for (const l of [...listeners]) l()
}

/** Adopt newer vehicle data saved by the background task without labelling it live. */
export function reloadVehicleCache():void{
 if(state.busy)return
 if(!state.live){
  const snap=loadBodySnapshot<VehicleStatus>()
  if(snap&&snap.at>(state.statusAt??0))set({status:snap.status,statusAt:snap.at,selective:snap.selective===true,live:false})
 }
 if(state.carLoading||state.carLive||!state.config.paired)return
 const car=loadCarSnapshot(state.config.vin)
 if(car?.at&&car.at>(state.carAt??0))set({car:car.car,carAt:car.at,carTimes:car.times??{},carLive:false})
}
export function getState(): AppState {
  return state
}

/** 订阅状态变化，返回取消函数 */
export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** 订阅车辆推送的原始状态（调试页用） */
export function onPush(fn: (s: VehicleStatus) => void): () => void {
  pushListeners.add(fn)
  return () => {
    pushListeners.delete(fn)
  }
}

export function useApp(): AppState {
  const [s, setS] = useState<AppState>(state)
  useEffect(() => subscribe(() => setS(state)), [])
  return s
}

function applyStatus(st: VehicleStatus, refreshWidget = false): void {
  if(!hasBodyStatus(st)){log.warn("VCSEC 返回空状态，忽略");return}
  const at: number = Date.now()
  if(!st.closureStatuses)log.info("VCSEC 有效状态：开合组省略；按原版零值兼容")
  // 单门弹开后车辆报 UNLOCKED，但实测其余门和前后备箱仍然拉不开：这个标记的规则见 core/widget_cmds 的 nextSelective
  const selective: boolean = nextSelective(state.selective, null, false, st.vehicleLockState)
  const previous = state.status
  const widgetChanged = refreshWidget && (!state.live || selective !== state.selective ||
    bodyLock(previous) !== bodyLock(st) || previous?.userPresence !== st.userPresence ||
    previous?.vehicleSleepStatus !== st.vehicleSleepStatus ||
    WIDGET_CLOSURES.some(key => bodyClosure(previous, key) !== bodyClosure(st, key)))
  set({ status: st, statusAt: at, live: true, selective })
  // 单门弹开标记一起保存：重新打开 App 时车辆仍报 UNLOCKED，但其余门其实还锁着
  saveSnapshot({ status: st, at, selective })
  if (widgetChanged) {
    try { Widget.reloadAll() } catch (_) {}
  }
}

client.onStatusPush = (st: VehicleStatus) => {
  applyStatus(st, true)
  for (const l of [...pushListeners]) l(st)
}

let rssiTimer: ReturnType<typeof setInterval> | null = null
let doorAutomationMonitoring = false
let awayLockSignal = initialAwayLockSignal
let approachSignal = initialApproachSignal
let doorAutomationGeneration = 0

function disarmApproachUnlock(): void {
  approachSignal = { ...initialApproachSignal, armed: false }
}

function resetDoorAutomationSamples(): void {
  awayLockSignal = initialAwayLockSignal
  approachSignal = { ...initialApproachSignal, armed: approachSignal.armed }
  doorAutomationGeneration++
}

export function setDoorAutomationMonitoring(active: boolean): void {
  if (active === doorAutomationMonitoring) return
  doorAutomationMonitoring = active
  resetDoorAutomationSamples()
}

function doorAutomationAvailable(): boolean {
  return doorAutomationMonitoring && state.hasKey && state.config.paired &&
    state.conn === "connected" && client.connected
}

async function considerDoorAutomation(rssi: number | null, sampledAt: number): Promise<void> {
  if (!doorAutomationAvailable()) return
  const unlockEnabled = state.config.approachUnlockEnabled === true
  const lockEnabled = state.config.awayLockEnabled === true
  if (unlockEnabled) approachSignal = observeApproachSignal(approachSignal, rssi, sampledAt)
  if (lockEnabled) awayLockSignal = observeAwayLockSignal(awayLockSignal, rssi, sampledAt)
  const unlock = unlockEnabled && hasApproach(approachSignal)
  const lock = lockEnabled && hasDeparture(awayLockSignal)
  if ((!unlock && !lock) || state.busy || state.carLoading || connecting) return

  const generation = doorAutomationGeneration
  const vin = state.config.vin
  const currentAttempt = () => generation === doorAutomationGeneration && state.config.vin === vin &&
    doorAutomationAvailable() && Date.now() - sampledAt <= AUTO_LOCK_ATTEMPT_MS
  if (unlock) {
    disarmApproachUnlock()
    const stillAllowed = () => currentAttempt() && state.config.approachUnlockEnabled === true
    set({ busy: "approachUnlock" })
    try {
      const before = await client.status()
      if (!stillAllowed() || !canUnlockVehicle(before)) return
      await client.unlock(async () => {
        if (!stillAllowed()) throw new Error("已停止靠近解锁")
        const latest = await client.transport.readRSSI()
        if (!stillAllowed() || !isApproachSignal(latest) || !canUnlockVehicle(client.lastStatus)) {
          throw new Error("靠近信号或车锁状态已变化")
        }
      })
      const result = await client.status()
      if (state.config.vin === vin && state.conn === "connected") {
        set({ selective: false })
        applyStatus(result, true)
      }
      if (bodyLock(result) !== LockState.UNLOCKED) log.warn("靠近解锁已发送，未确认车辆已解锁")
    } catch (cause) {
      log.warn("靠近解锁未确认：" + describeError(cause))
    } finally {
      if (state.busy === "approachUnlock") set({ busy: null })
    }
    return
  }

  // The next away-lock attempt needs a new near-to-far cycle.
  awayLockSignal = initialAwayLockSignal
  const stillAllowed = () => currentAttempt() && state.config.awayLockEnabled === true
  set({ busy: "awayLock" })
  try {
    const before = await client.status()
    if (!stillAllowed() || !canLockEmptyVehicle(before)) return
    const drive = await client.carState("drive", false)
    const driveReadAt = Date.now()
    if (!stillAllowed() || !isParked(drive)) return
    const current = await client.status()
    if (!stillAllowed() || !canLockEmptyVehicle(current)) return
    const latest = await client.transport.readRSSI()
    if (!stillAllowed() || !isDepartureSignal(latest) || Date.now() - driveReadAt > 5000) return
    await client.lock()
    const result = await client.status()
    if (state.config.vin === vin && state.conn === "connected") {
      set({ selective: false })
      applyStatus(result, true)
    }
    if (!isLockedState(bodyLock(result))) log.warn("离车上锁已发送，未确认车辆已上锁")
  } catch (cause) {
    log.warn("离车上锁未确认：" + describeError(cause))
  } finally {
    if (state.busy === "awayLock") set({ busy: null })
  }
}

function startRssi(): void {
  if (rssiTimer !== null) return
  let sampling = false
  const tick = async (): Promise<void> => {
    if (sampling) return
    sampling = true
    try {
      const readStartedAt = Date.now()
      const value = await client.transport.readRSSI()
      if (rssiTimer === timer) {
        const sampledAt = Date.now()
        const rssi = typeof value === "number" && Number.isFinite(value) && value < 0 && value >= -120 ? value : null
        set({ rssi })
        // A delayed callback can arrive after iOS resumes the script. Don't count it as a new sample.
        await considerDoorAutomation(sampledAt - readStartedAt <= RSSI_INTERVAL_MS ? rssi : null, sampledAt)
      }
    } finally {
      sampling = false
    }
  }
  const timer = setInterval(() => void tick(), RSSI_INTERVAL_MS)
  rssiTimer = timer
  void tick()
}

function stopRssi(): void {
  if (rssiTimer !== null) clearInterval(rssiTimer)
  rssiTimer = null
  resetDoorAutomationSamples()
}

client.transport.onStateChange = (s: ConnState, err?: string) => {
  if (s === "connected") startRssi()
  else stopRssi()
  set({ conn: s, connErr: err ?? null, live: s === "connected" ? state.live : false, carLive: s === "connected" ? state.carLive : false, rssi: s === "connected" ? state.rssi : null, driving: s === "connected" ? state.driving : null })
}

export function reloadKeyInfo(): void {
  set({ hasKey: hasPrivateKey(), config: loadConfig() })
  void getPublicKeyId().then((id: string | null) => set({ keyId: id }))
}

export function updateConfig(patch: Partial<VehicleConfig>): void {
  const c: VehicleConfig = { ...loadConfig(), ...patch }
  const changedVehicle = c.vin !== state.config.vin
  if (changedVehicle) {
    c.awayLockEnabled = false
    c.approachUnlockEnabled = false
  }
  const changedUnlock = c.approachUnlockEnabled !== state.config.approachUnlockEnabled
  if (changedVehicle || changedUnlock || c.paired !== state.config.paired) approachSignal = initialApproachSignal
  if (changedVehicle || changedUnlock || c.awayLockEnabled !== state.config.awayLockEnabled || c.paired !== state.config.paired) {
    resetDoorAutomationSamples()
  }
  saveConfig(c)
  if (changedVehicle) {
    set({config:c,car:{},carAt:null,carTimes:{},carLive:false,status:null,statusAt:null,live:false,selective:false,driving:null})
    try { Storage.remove(ST_CAR); Storage.remove("tesla_key.snapshot.v1") } catch (_) {}
  } else set({ config: c })
}

let connecting: Promise<void> | null = null

/** 连接并读一次状态；已连接则直接返回 */
export function ensureConnected(): Promise<void> {
  if (client.connected) return Promise.resolve()
  if (connecting) return connecting
  connecting = (async () => {
    try {
      await client.connect()
      applyStatus(await client.status(), true)
    } finally {
      connecting = null
    }
  })()
  return connecting
}

/** Refresh VCSEC independently of infotainment and never request wake. */
export async function refreshBody(silent=false): Promise<void> {
  if (state.busy || state.carLoading) return
  set({busy:"bodyStatus"})
  try { await ensureConnected(); const st=await client.status(); if(!hasBodyStatus(st))throw Error("车辆返回空状态");applyStatus(st);set({connErr:null});Widget.reloadAll() }
  catch(e:any) { set({live:false,connErr:describeError(e)}); if(!silent)await Dialog.alert({title:"读取车身失败",message:describeError(e)}) }
  finally { set({busy:null}) }
}

/** 打开页面时自动连接；失败只记录，不弹窗 */
export function autoConnect(): void {
  if(!state.hasKey||!state.config.paired)return
  ensureConnected().catch((e: any) => {
    log.warn("自动连接失败: " + describeError(e))
    set({ connErr: describeError(e) })
  })
}

export async function disconnect(): Promise<void> {
  await client.disconnect()
}

/**
 * 执行一条指令：需要时先连接，结束后读一次状态。
 * 失败弹窗显示中文原因；「可能已执行」的错误也照实提示。
 */
export async function run(key: string, job: () => Promise<void>): Promise<boolean> {
  if (state.busy || state.carLoading) return false
  set({ busy: key })
  try {
    // 兜底：任何一步卡住（例如蓝牙 Promise 不返回），最多 2 分钟后放开界面
    let timer: any = null
    const limit: Promise<never> = new Promise<never>((_r, reject: (e: Error) => void) => {
      timer = setTimeout(() => reject(new TeslaError("STUCK", "操作超过 2 分钟没有结束，已放弃等待", false, true)), RUN_LIMIT_MS)
    })
    try {
      await Promise.race([(async () => {
        await ensureConnected()
        await job()
      })(), limit])
    } finally {
      clearTimeout(timer)
    }
    try {
      applyStatus(await client.status())
    } catch (e: any) {
      set({live:false})
      log.warn("指令后读取状态失败: " + describeError(e))
    }
    set({ busy: null, okCount: state.okCount + 1 })
    try{Widget.reloadAll()}catch(_){}
    return true
  } catch (e: any) {
    set({ busy: null, errCount: state.errCount + 1 })
    const maybe: string = e?.possibleSuccess ? "\n\n指令可能已经执行，请看车辆状态确认。" : ""
    await Dialog.alert({ title: "没有完成", message: describeError(e) + maybe })
    return false
  }
}

/**
 * 小组件通过 ScriptSession 交给主脚本的指令。不弹窗，结果返回给小组件；
 * 每条指令都要能重复执行（小组件在主脚本超时后会改走直连，可能再执行一次）：前后备箱的 MOVE 按当前状态决定发不发
 */
export async function handleRemote(cmd: unknown): Promise<{ ok: boolean; error?: string; ms?: number }> {
  if (!isWidgetCommand(cmd)) return { ok: false, error: "不支持的指令" }
  if(!state.hasKey||!state.config.paired)return {ok:false,error:"请先完成蓝牙钥匙配对"}
  if(state.busy||state.carLoading)return {ok:false,error:"车辆正在处理其他请求，请稍后重试"}
  log.info(`小组件指令：${cmd}`)
  const t0: number = Date.now()
  set({busy:"widget"})
  const r = await doRemote(cmd)
  if(!r.ok)set({busy:null})
  log.info(`小组件指令完成：${r.ok ? "成功" : "失败 " + r.error}，主脚本用时 ${Date.now() - t0} ms`)
  return { ...r, ms: Date.now() - t0 }
}

async function doRemote(cmd: WidgetCommand): Promise<{ ok: boolean; error?: string }> {
  try {
    await ensureConnected()
    if (cmd === "unlock" || cmd === "lock") {
      if (cmd === "unlock") await client.unlock()
      else {
        if (state.config.approachUnlockEnabled) disarmApproachUnlock()
        await client.lock()
      }
      set({ selective: false })
    } else {
      // 开合类指令按最新状态决定发不发（已经到位就不发，重复执行也安全）
      const st: VehicleStatus = await client.status()
      const req: Record<string, number> | null = checkedClosureRequest(cmd, st)
      if (!req) log.info(`${COMMAND_ZH[cmd]}：已经是目标状态，不发送`)
      else if (isDoorCommand(cmd)) {
        await client.door(WIDGET_DOORS[cmd])
        if (isLockedState(st.vehicleLockState)) set({ selective: true })
      } else if (cmd === "frunk_open") await client.openFrunk()
      else if (cmd === "trunk_open") await client.openTrunk()
      else if (cmd === "trunk_close") await client.closeTrunk()
      else if (cmd === "charge_open") await client.openChargePort()
      else if (cmd === "charge_close") await client.closeChargePort()
    }
    // 指令已发出就先回复小组件（不让小组件那边等到超时、改走直连再发一次），
    // 再在后台等车辆动完、存快照、刷新小组件
    void settleAndReload(cmd).catch(e=>log.warn("小组件状态确认失败: "+describeError(e))).finally(()=>{if(state.busy==="widget")set({busy:null})})
    return { ok: true }
  } catch (e: any) {
    return { ok: false, error: describeError(e) }
  }
}

async function settleAndReload(cmd: WidgetCommand): Promise<void> {
  const w = await waitForTarget(cmd, () => client.status())
  log.info(`${COMMAND_ZH[cmd]}：${w.reached ? "已到位" : "未确认到位"}，用时 ${w.ms} ms`)
  if (w.status) applyStatus(w.status)
  Widget.reloadAll()
}

// ---- 车机（Infotainment） ----

/** 复用车机请求互斥，位置不进入通用状态缓存或行车统计。自动读取只使用已建立的连接。 */
export async function readVehiclePosition(expectedVin: string, automatic = false, maxAgeMs?: number): Promise<PositionFix> {
  if (!expectedVin || state.config.vin !== expectedVin || !state.hasKey || !state.config.paired) {
    throw new Error("请先完成当前车辆的蓝牙钥匙配对。")
  }
  if (state.busy || state.carLoading) throw new Error("车辆正在处理其他请求，请稍后重试。")
  if (automatic && (!client.connected || !state.live || state.status?.vehicleSleepStatus !== SleepStatus.AWAKE)) {
    throw new Error("车辆尚未就绪。")
  }
  set({ busy: "vehiclePosition" })
  try {
    if (!automatic) {
      await ensureConnected()
      if (state.config.vin !== expectedVin) throw new Error("车辆已切换，请重新读取。")
      if (!state.live || state.status?.vehicleSleepStatus !== SleepStatus.AWAKE) {
        applyStatus(await client.status())
      }
      if (state.live && state.status?.vehicleSleepStatus === SleepStatus.ASLEEP) {
        throw new Error("车辆正在休眠，请在车辆唤醒后重试。")
      }
    }
    const location = await client.locationState()
    if (state.config.vin !== expectedVin) throw new Error("车辆已切换，请重新读取。")
    let fix = readVehiclePositionFix(location, Date.now())
    if (!automatic && (!fix || !isRecentVehicleFix(fix, Date.now(), maxAgeMs))) {
      // 手动刷新时给车机一次更新旧定位的机会。第二次失败仍可使用第一份有效回包。
      await sleep(1000)
      if (state.config.vin !== expectedVin) throw new Error("车辆已切换，请重新读取。")
      const retry = await client.locationState().catch(() => null)
      if (state.config.vin !== expectedVin) throw new Error("车辆已切换，请重新读取。")
      const newerFix = retry && readVehiclePositionFix(retry, Date.now())
      if (newerFix && (!fix || (newerFix.capturedAt ?? 0) > (fix.capturedAt ?? 0))) fix = newerFix
    }
    if (!fix) throw new Error("车辆未返回有效的 GPS 坐标。")
    return fix
  } finally {
    set({ busy: null })
  }
}

const ALL_CATS: Category[] = Object.keys(CATEGORIES) as Category[]
let refreshing: Promise<void> | null = null

/** The home speed read is transient and never wakes the vehicle. */
export async function refreshDrivingStatus(): Promise<void> {
  if (state.busy || state.carLoading || !state.hasKey || !state.config.paired ||
      !client.connected || !state.live || state.status?.vehicleSleepStatus !== SleepStatus.AWAKE) return
  const vin = state.config.vin
  set({ busy: "drivingStatus" })
  try {
    const data = await client.carState("drive", false, 3500)
    if (state.config.vin === vin && state.conn === "connected") {
      set({ driving: readDrivingStatus(data, Date.now()) })
    }
  } catch {
    if (state.config.vin === vin) set({ driving: null })
  } finally {
    set({ busy: null })
  }
}

/**
 * 读车机状态（逐个分类，车机睡着会先唤醒）。一个分类失败不影响其他分类；
 * 唤醒 / 握手这类整体性失败直接结束。
 */
export function refreshCar(cats: Category[] = ALL_CATS, wake: boolean = true, shouldContinue:()=>boolean=()=>true): Promise<void> {
  if (refreshing) return refreshing
  if (!cats.length || state.busy || !shouldContinue()) return Promise.resolve()
  refreshing = (async () => {
    set({ carLoading: true, carErr: null })
    // carErr 只表示整体失败（一个分类都没读到）；单个分类读不到记在 carMissing
    let lastErr: string | null = null
    let reads=0
    try {
      const vin = state.config.vin
      await ensureConnected()
      for (const cat of cats) {
        if(!shouldContinue()||(!wake&&state.status?.vehicleSleepStatus!==SleepStatus.AWAKE))break
        if(vin!==state.config.vin)throw Error("车辆配置已改变，请重新读取")
        try {
          const data: Msg = await client.carState(cat, wake)
          const missing: Partial<Record<Category, string>> = { ...state.carMissing }
          delete missing[cat]
          if(vin!==state.config.vin)throw Error("车辆配置已改变，请重新读取")
          const at=Date.now()
          reads++
          if (cat === "drive" && state.conn === "connected") set({ driving: readDrivingStatus(data, at) })
          set({ car: { ...state.car, [cat]: data }, carAt: at, carTimes:{...state.carTimes,[cat]:at}, carLive: true, carMissing: missing })
          const sample = vehicleSample(vin, cat, data, at)
          if (sample) record(sample)
        } catch (e: any) {
          const msg: string = describeError(e)
          log.warn(`读取车机 ${cat} 失败: ${msg}`)
          set({ carMissing: { ...state.carMissing, [cat]: msg } })
          lastErr = msg
        }
      }
      try {
        Storage.set(ST_CAR, { car: state.car, at: state.carAt, vin:state.config.vin, times:state.carTimes })
        Widget.reloadAll()
      } catch (_e) {
        // 快照只是缓存
      }
    } catch (e: any) {
      lastErr = describeError(e)
    } finally {
      set({ carLoading: false, carErr: reads===0?lastErr:null, carLive:reads>0&&state.conn==="connected" })
      refreshing = null
    }
  })()
  return refreshing
}

/** 发一条车机指令，成功后在后台刷新相关分类 */
function carRun(key: string, action: Msg, what: string, cats: Category[]): Promise<boolean> {
  return run(key, async () => {
    await client.car(action, what)
  }).then((ok: boolean) => {
    if (ok && cats.length) void refreshCar(cats)
    return ok
  })
}

/** 场景仅在前台确认后执行；逐条串行，失败立即停止，不自动重试。 */
export async function runScene(id: unknown): Promise<void> {
  const scene = findScene(id)
  if (!scene || state.busy || state.carLoading) return
  if (!state.hasKey || !state.config.paired) {
    await Dialog.alert({title:"请先配对", message:"进入钥匙与设置，使用自己的钥匙卡完成配对。"})
    return
  }
  if (!(await Dialog.confirm({title:scene.title, message:scene.detail + "\n仅限车辆停稳时使用。", confirmLabel:"执行"}))) return
  if (state.busy||state.carLoading) return
  if (scene.id === "parking") {
    let report = ""
    const ok = await run("scene", async () => {
      const status = await client.status()
      report = parkingReport(status,state.selective)
    })
    if (ok) await Dialog.alert({title:"停车检查（本次读取）",message:report})
    return
  }
  let done = 0
  const deadline = Date.now() + 110000
  const ok = await run("scene", async () => {
    await executeSteps(scene.steps, async (step: SceneStep) => {
      const action = step.kind === "climate" ? Act.climate(step.on)
        : step.kind === "temp" ? Act.temps(step.value, step.value)
        : step.kind === "seat" ? Act.seatHeaters([["FRONT_LEFT",step.level]])
        : Act.flash()
      await client.car(action, scene.title + " " + (done + 1))
      done++
    }, () => state.busy === "scene" && Date.now() < deadline)
  })
  if (ok && scene.id !== "flash") {
    await refreshCar(["climate"], false)
    Widget.reloadAll()
  }
  await Dialog.alert({title:ok ? "场景指令已返回" : "场景未完成", message:"车辆已确认的步骤："+done+"/"+scene.steps.length+"。"+(ok ? "请以车辆实际状态为准。" : "已停止后续步骤；已执行的指令不会自动回滚，请检查车辆。")})
}

/** 让用户输入一个数，范围外返回 null */
async function askNumber(title: string, message: string, initial: number | undefined, min: number, max: number): Promise<number | null> {
  const raw: string | null = await Dialog.prompt({ title, message, defaultValue: initial != null ? String(initial) : "", keyboardType: "decimalPad" })
  if (raw == null || raw.trim() === "") return null
  const v: number = Number(raw.trim())
  if (!Number.isFinite(v) || v < min || v > max) {
    await Dialog.alert({ title: "数值超出范围", message: `请输入 ${min} 到 ${max} 之间的数。` })
    return null
  }
  return v
}

export const carActions = {
  climate: (on: boolean) => carRun("climate", Act.climate(on), on ? "开空调" : "关空调", ["climate"]),
  temp: async () => {
    const cl: Msg = state.car.climate ?? {}
    const min: number = cl.min_avail_temp_celsius ?? 15
    const max: number = cl.max_avail_temp_celsius ?? 28
    const v: number | null = await askNumber("设定温度", `摄氏度，${min} 到 ${max}，主驾和副驾同时设置`, cl.driver_temp_setting, min, max)
    if (v != null) await carRun("temp", Act.temps(v, v), "设定温度", ["climate"])
  },
  seatHeater: (seat: Seat, level: HeaterLevel) => carRun("seat", Act.seatHeaters([[seat, level]]), "座椅加热", ["climate"]),
  steeringHeater: (on: boolean) => carRun("wheel", Act.steeringHeater(on), "方向盘加热", ["climate"]),
  defrost: (on: boolean) => carRun("defrost", Act.defrostMax(on), "最大除霜", ["climate"]),
  keeper: (mode: number) => carRun("keeper", Act.keeper(mode), "保持空调", ["climate"]),
  chargeStart: () => carRun("charge", Act.chargeStart(), "开始充电", ["charge"]),
  chargeStop: () => carRun("charge", Act.chargeStop(), "停止充电", ["charge"]),
  chargeLimit: async () => {
    const ch: Msg = state.car.charge ?? {}
    const min: number = ch.charge_limit_soc_min ?? 50
    const max: number = ch.charge_limit_soc_max ?? 100
    const v: number | null = await askNumber("充电上限", `百分比，${min} 到 ${max}`, ch.charge_limit_soc, min, max)
    if (v != null) await carRun("chargeLimit", Act.chargeLimit(Math.round(v)), "设置充电上限", ["charge"])
  },
  chargeAmps: async () => {
    const ch: Msg = state.car.charge ?? {}
    const max: number = ch.charge_current_request_max ?? 32
    const v: number | null = await askNumber("充电电流", `安培，1 到 ${max}`, ch.charging_amps ?? ch.charge_current_request, 1, max)
    if (v != null) await carRun("chargeAmps", Act.chargeAmps(Math.round(v)), "设置充电电流", ["charge"])
  },
  windows: async (cmd: "vent" | "close") => {
    if (cmd === "close") {
      const ok: boolean = await Dialog.confirm({ title: "关闭全部车窗", message: "车辆不会检查窗边有没有人或物，请确认车窗附近安全。", confirmLabel: "关闭" })
      if (!ok) return
    }
    await carRun("windows", Act.windows(cmd), cmd === "vent" ? "车窗通风" : "关闭车窗", ["closures"])
  },
  sentry: (on: boolean) => carRun("sentry", Act.sentry(on), on ? "开启哨兵" : "关闭哨兵", ["closures"]),
  honk: async () => {
    const ok: boolean = await Dialog.confirm({ title: "鸣笛", message: "车辆须在 P 挡。", confirmLabel: "鸣笛" })
    if (ok) await carRun("honk", Act.honk(), "鸣笛", [])
  },
  flash: () => carRun("flash", Act.flash(), "闪灯", []),
  media: (cmd: "toggle" | "next" | "prev" | "up" | "down" | "nextFavorite" | "prevFavorite") => {
    const a: Msg = cmd === "toggle" ? Act.mediaToggle() : cmd === "next" ? Act.mediaNext() : cmd === "prev" ? Act.mediaPrev() : cmd === "nextFavorite" ? Act.mediaNextFavorite() : cmd === "prevFavorite" ? Act.mediaPrevFavorite() : Act.volume(cmd === "up" ? 1 : -1)
    return carRun("media", a, "媒体", ["media","mediaDetail"])
  },

  // ---- 第四档：都要二次确认；PIN 每次现场输入，不保存 ----

  valetOn: async () => {
    const pin: string | null = await askPin("开启代客模式", "设置一个 4 位数字 PIN，关闭代客模式时车上要输入它。代客模式会限制速度和功能，并关闭 PIN 驾驶。")
    if (pin == null) return
    if (await confirm("开启代客模式", "确认开启？", "开启")) await carRun("valet", Act.valet(true, pin), "开启代客模式", ["closures"])
  },
  valetOff: async () => {
    if (!(await confirm("关闭代客模式", "确认关闭代客模式？", "关闭"))) return
    const ok: boolean = await run("valet", async () => {
      try {
        await client.car(Act.valet(false, ""), "关闭代客模式")
      } catch (e: any) {
        // SDK：关闭时车辆回 already off 视为成功
        if (!(e instanceof TeslaError && e.code === "CAR_ERROR" && e.message.includes("already off"))) throw e
      }
    })
    if (ok) void refreshCar(["closures"])
  },
  resetValetPin: async () => {
    if (await confirm("重置代客 PIN", "清除代客模式的 PIN（须先关闭代客模式）。", "重置")) await carRun("valetPin", Act.resetValetPin(), "重置代客 PIN", ["closures"])
  },
  speedLimitSet: async () => {
    const lm: Msg = state.car.closures?.speed_limit_mode ?? {}
    const min: number = Math.ceil((lm.min_limit_mph ?? 50) * KMH_PER_MPH)
    const max: number = Math.floor((lm.max_limit_mph ?? 90) * KMH_PER_MPH)
    const cur: number | undefined = lm.current_limit_mph != null ? Math.round(lm.current_limit_mph * KMH_PER_MPH) : undefined
    const kmh: number | null = await askNumber("限速值", `公里每小时，${min} 到 ${max}（车辆按英里每小时保存，会有 1 km/h 左右的换算误差）`, cur, min, max)
    if (kmh == null) return
    if (await confirm("设置限速值", `设为 ${Math.round(kmh)} km/h？只改数值，不会启用限速。`, "设置")) {
      await carRun("speedLimit", Act.speedLimitSet(kmh / KMH_PER_MPH), "设置限速值", ["closures"])
    }
  },
  speedLimitActivate: async (on: boolean) => {
    const pin: string | null = await askPin(on ? "启用限速" : "停用限速", on ? "输入 4 位限速 PIN（第一次启用时就是设定 PIN）。" : "输入启用限速时设定的 4 位 PIN。")
    if (pin == null) return
    if (await confirm(on ? "启用限速" : "停用限速", on ? "启用后车速会被限制在设定值。" : "确认停用限速？", on ? "启用" : "停用")) {
      await carRun("speedLimit", Act.speedLimitActivate(on, pin), on ? "启用限速" : "停用限速", ["closures"])
    }
  },
  speedLimitClearPin: async () => {
    const pin: string | null = await askPin("清除限速 PIN", "输入当前的 4 位限速 PIN。清除后限速会停用。")
    if (pin == null) return
    if (await confirm("清除限速 PIN", "确认清除？", "清除")) await carRun("speedLimit", Act.speedLimitClearPin(pin), "清除限速 PIN", ["closures"])
  },
  speedLimitClearPinAdmin: async () => {
    if (await confirm("忘记 PIN：用车主钥匙清除", "不需要旧 PIN，直接停用限速并清除 PIN（需要车主钥匙，固件 2023.38 以上）。", "清除")) {
      await carRun("speedLimit", Act.speedLimitClearPinAdmin(), "清除限速 PIN（车主）", ["closures"])
    }
  },
  lowPower: async (on: boolean) => {
    const msg: string = on ? "车辆会减少待机耗电，但手机唤醒和连接会变慢。" : "关闭后待机耗电会增加。"
    if (await confirm(on ? "开启低功耗模式" : "关闭低功耗模式", msg, on ? "开启" : "关闭")) await carRun("lowPower", Act.lowPower(on), "低功耗模式", [])
  },
  keepAccessoryPower: async (on: boolean) => {
    const msg: string = on ? "下车后 USB、无线充电和 12V 插座继续供电，直到车辆进入低功耗；即使没接设备也会多耗电。" : "下车后附件按正常逻辑断电。"
    if (await confirm(on ? "开启保持附件供电" : "关闭保持附件供电", msg, on ? "开启" : "关闭")) await carRun("accessory", Act.keepAccessoryPower(on), "保持附件供电", [])
  },
  updateSchedule: async () => {
    const min: number | null = await askNumber("安排安装软件更新", "多少分钟后开始安装（1 到 1440）。安装期间车辆不能使用，开始后不能取消。", 2, 1, 1440)
    if (min == null) return
    if (await confirm("安排安装", `${Math.round(min)} 分钟后开始安装？`, "安排")) {
      await carRun("update", Act.updateSchedule(Math.round(min) * 60), "安排软件更新", ["update"])
    }
  },
  updateCancel: async () => {
    if (await confirm("取消安装倒计时", "已经开始安装的更新不能取消。", "取消安装")) await carRun("update", Act.updateCancel(), "取消软件更新", ["update"])
  },
}

const KMH_PER_MPH: number = 1.609344

function confirm(title: string, message: string, confirmLabel: string): Promise<boolean> {
  return Dialog.confirm({ title, message, confirmLabel })
}

/** 输入 4 位数字 PIN（遮挡显示，不保存）；格式不对返回 null */
async function askPin(title: string, message: string): Promise<string | null> {
  const raw: string | null = await Dialog.prompt({ title, message, obscureText: true, keyboardType: "numberPad", placeholder: "4 位数字" })
  if (raw == null || raw === "") return null
  const pin: string = raw.trim()
  if (!isValidPin(pin)) {
    await Dialog.alert({ title: "PIN 格式不对", message: "PIN 必须是 4 位数字。" })
    return null
  }
  return pin
}

/** Use a near-contemporaneous secondary BLE response only when VCSEC omits a field. */
export function displayClosure(s:AppState,key:string):number|undefined {
  if(!s.hasKey||!s.config.paired||!s.status)return undefined
  const recent=(cat:Category)=>s.live&&s.conn==="connected"&&!!s.carTimes[cat]&&Math.abs((s.statusAt??0)-(s.carTimes[cat]??0))<=15000&&Date.now()-(s.carTimes[cat]??0)<=60000
  return resolvedClosure(s.status,key,recent("closures")?s.car.closures:undefined,recent("charge")?s.car.charge:undefined)
}
async function readClosure(key:string):Promise<number|undefined>{
  const st=await client.status()
  applyStatus(st)
  const v=st.closureStatuses?.[key]
  if(v!=null && v!==ClosureState.UNKNOWN && v!==ClosureState.FAILED_UNLATCH)return v
  if(st.vehicleSleepStatus===SleepStatus.AWAKE){
    try{
      const cat:Category=key==="chargePort"?"charge":"closures"
      const d=await client.carState(cat,false)
      return resolvedClosure(st,key,cat==="closures"?d:undefined,cat==="charge"?d:undefined)
    }catch(e:any){log.warn("开合状态辅助读取失败: "+describeError(e))}
  }
  return bodyClosure(st,key)
}

// ---- 指令 ----

/** 开着（含半开、正在打开），定义在 core/widget_cmds，界面和小组件共用 */
export const isOpen = closureOpen

export const actions = {
  unlock: () => run("unlock", async () => {
    await client.unlock()
    set({ selective: false })
  }),
  lock: () => run("lock", async () => {
    if (state.config.approachUnlockEnabled) disarmApproachUnlock()
    await client.lock()
    set({ selective: false })
  }),
  wake: () => run("wake", () => client.wake()),
  trunk: (expected?:number) => run("rearTrunk", async () => {
    const v=await readClosure("rearTrunk")
    if(expected!=null && (v===ClosureState.CLOSED)!==(expected===ClosureState.CLOSED))throw Error("后备箱状态已改变，请重新确认")
    if(v===ClosureState.CLOSED || v===ClosureState.OPEN || v===ClosureState.AJAR) {
      // 原版 MOVE 切换，车辆最新状态须明确
      await client.openTrunk(v)
    } else throw Error("后备箱状态未确认，请刷新后重试")
  }),
  frunk: async () => {
    const ok: boolean = await Dialog.confirm({ title: "打开前备箱", message: "前备箱打开后需要手动按下关闭。" })
    if (ok) await run("frontTrunk", async () => {
      if(await readClosure("frontTrunk")!==ClosureState.CLOSED)throw Error("前备箱未确认关闭，请刷新后重试")
      await client.openFrunk()
    })
  },
  /** 充电口：开着就关，否则打开 */
  chargePort: (expected?:number) => run("chargePort", async () => {
    const v=await readClosure("chargePort")
    if(expected!=null && (v===ClosureState.CLOSED)!==(expected===ClosureState.CLOSED))throw Error("充电口状态已改变，请重新确认")
    if(v===ClosureState.CLOSED)await client.openChargePort()
    else if(v===ClosureState.OPEN||v===ClosureState.AJAR)await client.closeChargePort()
    else throw Error("充电口状态未确认，请刷新后重试")
  }),
  door: (key: DoorKey) => run(key, async () => {
    const wasLocked: boolean = isLockedState(state.status?.vehicleLockState)
    if(await readClosure(key)!==ClosureState.CLOSED)throw Error("车门未确认关闭，请刷新后重试")
    await client.door(key)
    if (wasLocked) set({ selective: true })
  }),
}

export function isAsleep(st: VehicleStatus | null): boolean {
  return (st?.vehicleSleepStatus ?? 0) === SleepStatus.ASLEEP
}
