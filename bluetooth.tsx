// The registered task uses the existing BLE connection for a short, read-only refresh.
import { BACKGROUND_ID, BG_CONFIG, BG_LAST_READ, BG_RESULT, BG_WIDGET_REQUEST } from "./core/background_status"
import { BG_SIGNAL, readBackgroundSignal, type BackgroundSignal } from "./core/background_signal"
import { loadConfig } from "./core/keys_lite"
import { SleepStatus } from "./core/proto_consts"
import { loadSnapshot, saveSnapshot, nextSelective } from "./core/widget_cmds"
import { BackgroundTransport } from "./client/background_transport"

const EVENT_BUDGET_MS = 10_000

BluetoothBackground.handleEvents(async (event, context) => {
  if (event.taskId !== BACKGROUND_ID) return
  if (event.type === "gap" || event.type === "disconnected") {
    await context.checkpoint.write({ state: event.type, at: Date.now() })
    return
  }
  if (event.type !== "ready") return

  const startedAt = Date.now()
  let vin: string | undefined
  try {
    if (typeof Storage === "undefined") throw Error("后台环境未提供共享存储")
    const target = Storage.get<{ vin: string; localName: string }>(BG_CONFIG)
    const config = loadConfig()
    if (!target || !config.paired || !config.vin ||
        target.vin !== config.vin || target.localName !== config.localName) {
      throw Error("车辆配置已变化，请重新注册")
    }
    vin = target.vin
    const isCurrent = (): boolean => {
      const current = loadConfig()
      const registered = Storage.get<typeof target>(BG_CONFIG)
      return registered?.vin === target.vin && registered.localName === target.localName &&
        current.paired && current.vin === target.vin && current.localName === target.localName &&
        current.pairedAt === config.pairedAt
    }
    const state = await context.session.getState()
    if (config.peripheralId && state.peripheralId !== config.peripheralId) throw Error("蓝牙设备与已配对车辆不一致")

    const deadline = startedAt + EVENT_BUDGET_MS
    if (deadline - Date.now() >= 1500) {
      const signal = await readBackgroundSignal(context.session)
      if (!isCurrent()) throw Error("车辆配置已变化")
      try {
        const last = Storage.get<BackgroundSignal>(BG_SIGNAL)
        const previousSample = last?.vin === target.vin && last.pairedAt === config.pairedAt ? last.sample : undefined
        Storage.set<BackgroundSignal>(BG_SIGNAL, {
          vin: target.vin, pairedAt: config.pairedAt, at: Date.now(),
          state: signal.state, sample: signal.sample ?? previousSample,
        })
      } catch {
        // Signal diagnostics must not stop the vehicle status read.
      }
    }
    const transport = new BackgroundTransport(context.session, event.sessionEpoch, state.lastSequence, deadline)
    const status = await transport.bodyStatus()
    if (!isCurrent()) throw Error("车辆配置已变化")

    const previous = loadSnapshot()
    const at = Date.now()
    try { Storage.set(BG_LAST_READ, { vin, pairedAt: config.pairedAt, at }) } catch (_) {}
    if (!previous || previous.at <= startedAt) {
      saveSnapshot({ vin: target.vin, status, at,
        selective: nextSelective(previous?.selective === true, null, false, status.vehicleLockState) })
    }
    let fields: string[] = []
    let detail: string | undefined
    if (status.vehicleSleepStatus === SleepStatus.AWAKE && isCurrent() && deadline - Date.now() >= 500) {
      const receiving = transport.listen()
      try {
        const { refreshBackgroundVehicle } = await import("./client/background_vehicle")
        fields = await refreshBackgroundVehicle(transport, target.vin, deadline, isCurrent)
        if (!fields.length) detail = "车机未提供可保存的数据"
      } catch {
        detail = "后台车机认证或读取失败"
      } finally {
        transport.stop()
        await receiving
      }
    } else {
      detail = status.vehicleSleepStatus === SleepStatus.ASLEEP ? "车辆休眠" : "车机未就绪"
    }
    if (!isCurrent()) throw Error("车辆配置已变化")
    const result = { state: "read", at, vin, fields, detail }
    Storage.set(BG_RESULT, result)
    await context.checkpoint.write(result)
    try {
      // Some Scripting hosts expose widget reload only outside the background entry.
      const { Widget } = await import("scripting")
      if (typeof Widget?.reloadAll !== "function") throw Error("后台环境不支持请求小组件刷新")
      await Widget.reloadAll()
      if (isCurrent()) Storage.set(BG_WIDGET_REQUEST, { vin, pairedAt: config.pairedAt, at: Date.now(), requested: true })
    } catch (_) {
      try {
        if (isCurrent()) Storage.set(BG_WIDGET_REQUEST, { vin, pairedAt: config.pairedAt, at: Date.now(), requested: false })
      } catch (_) {}
    }
  } catch (cause) {
    const result = { state: "error", at: Date.now(), vin, error: String((cause as Error)?.message ?? cause) }
    try { if (typeof Storage !== "undefined") Storage.set(BG_RESULT, result) } catch (_) {}
    await context.checkpoint.write(result)
  }
})
