interface DriveState {
  shift_state?: { type?: string; P?: unknown; D?: unknown; R?: unknown; N?: unknown }
  speed_float?: unknown
  speed?: unknown
  timestamp?: { seconds?: number; nanos?: number }
}

export interface DrivingStatus {
  at: number
  label: string
  speedKmh?: number
  inGear: boolean
}

export function readDrivingStatus(data: DriveState, receivedAt: number): DrivingStatus | null {
  const shift = data.shift_state
  const gear = shift?.type ?? (["P", "D", "R", "N"] as const).find(key => shift?.[key] != null)
  const speedMph = [data.speed_float, data.speed].find(
    (value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0,
  )
  const speedKmh = speedMph === undefined ? undefined : Math.round(speedMph * 1.609344)
  const seconds = data.timestamp?.seconds
  const at = typeof seconds === "number" && seconds > 0
    ? seconds * 1000 + (data.timestamp?.nanos ?? 0) / 1e6
    : receivedAt
  const moving = speedMph !== undefined && speedMph > 0
  const label = gear === "P" && !moving ? "已驻车"
    : gear === "R" ? moving ? "倒车中" : "R 挡"
    : moving ? "行驶中"
    : gear === "D" ? "D 挡"
    : gear === "N" ? "N 挡"
    : speedKmh === 0 ? "已静止" : null
  if (!label) return null
  return { at, label, speedKmh, inGear: moving || gear === "D" || gear === "R" || gear === "N" }
}

export function recentDrivingStatus(status: DrivingStatus | null, now: number): DrivingStatus | null {
  return status && now - status.at >= -5_000 && now - status.at <= 15_000 ? status : null
}
