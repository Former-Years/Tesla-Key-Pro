export interface Coordinates {
  latitude: number
  longitude: number
}

export interface PositionFix {
  wgs84?: Coordinates
  gcj02?: Coordinates
  capturedAt?: number
  accuracyMeters?: number
}

export interface ParkingPosition extends PositionFix {
  vin: string
  source: "vehicle"
  savedAt: number
}

interface VehicleLocationState {
  latitude?: number
  longitude?: number
  native_latitude?: number
  native_longitude?: number
  native_type?: { WGS?: object; GCJ?: object }
  corrected_latitude?: number
  corrected_longitude?: number
  geo_latitude?: number
  geo_longitude?: number
  geo_accuracy?: number
  gps_as_of?: number
  estimated_gps_valid?: boolean
  estimated_to_raw_distance?: number
}

const RECENT_FIX_MS = 120_000
const MIN_RAW_DISAGREEMENT_METERS = 100
const ST_POSITION = "tesla_key.parking_position.v1"
const ST_BACKGROUND_POSITION = "tesla_key.background.position.v1"

export function coordinates(latitude: unknown, longitude: unknown): Coordinates | null {
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90) return null
  if (typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null
  if (latitude === 0 && longitude === 0) return null
  return { latitude, longitude }
}

export function validFixTime(value: unknown, now: number): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= now + 60_000
    ? value
    : undefined
}

export function isRecentVehicleFix(fix: PositionFix, now: number): boolean {
  return fix.capturedAt !== undefined && now - fix.capturedAt <= RECENT_FIX_MS
}

function loadStoredPosition(key: string, vin: string): ParkingPosition | null {
  try {
    const saved = Storage.get<ParkingPosition & Partial<Coordinates>>(key)
    if (saved?.vin !== vin || saved.source !== "vehicle") return null
    const now = Date.now()
    const savedAt = validFixTime(saved.savedAt, now)
    const wgs84 = coordinates(saved.wgs84?.latitude, saved.wgs84?.longitude)
      ?? coordinates(saved.latitude, saved.longitude)
    const gcj02 = coordinates(saved.gcj02?.latitude, saved.gcj02?.longitude)
    if (savedAt === undefined || (!wgs84 && !gcj02)) return null
    return { vin, source: "vehicle", savedAt, wgs84: wgs84 ?? undefined, gcj02: gcj02 ?? undefined,
      capturedAt: validFixTime(saved.capturedAt, now), accuracyMeters: saved.accuracyMeters }
  } catch {
    return null
  }
}

export function loadParkingPosition(vin: string): ParkingPosition | null {
  const foreground = loadStoredPosition(ST_POSITION, vin)
  const background = loadStoredPosition(ST_BACKGROUND_POSITION, vin)
  if (!foreground) return background
  if (!background) return foreground
  const diff = (background.capturedAt ?? 0) - (foreground.capturedAt ?? 0)
  return diff > 0 || (diff === 0 && background.savedAt > foreground.savedAt) ? background : foreground
}

export function saveParkingPosition(vin: string, fix: PositionFix, background = false): ParkingPosition {
  const previous = loadParkingPosition(vin)
  if (previous?.capturedAt !== undefined) {
    if (fix.capturedAt === undefined) throw new Error("车机未返回定位时间，已保留上次位置。")
    if (fix.capturedAt < previous.capturedAt) throw new Error("车机返回的位置较旧，已保留上次位置。")
  }
  const next: ParkingPosition = { ...fix, source: "vehicle", vin, savedAt: Date.now() }
  if (!Storage.set(background ? ST_BACKGROUND_POSITION : ST_POSITION, next)) throw new Error("无法保存车辆位置。")
  return next
}

export function readVehiclePositionFix(data: VehicleLocationState, now: number): PositionFix | null {
  const asOf = data.gps_as_of
  // gps_as_of 是 GPS 定位时间，接收回包的时间不能代替它。
  const capturedAt = typeof asOf === "number"
    ? validFixTime(asOf < 10_000_000_000 ? asOf * 1000 : asOf, now)
    : undefined

  const raw = coordinates(data.geo_latitude, data.geo_longitude)
  const accuracyMeters = typeof data.geo_accuracy === "number" && Number.isFinite(data.geo_accuracy) && data.geo_accuracy > 0
    ? data.geo_accuracy
    : undefined
  // 车机估算点通常更准。偏差显著且超过原始 GPS 的误差范围时，使用原始点。
  const estimatedInvalid = data.estimated_gps_valid === false
  const distance = data.estimated_to_raw_distance
  const rawDisagreement = typeof distance === "number" && Number.isFinite(distance)
    && distance >= Math.max(MIN_RAW_DISAGREEMENT_METERS, 3 * (accuracyMeters ?? 0))
  if (estimatedInvalid || (raw && rawDisagreement)) {
    return raw ? { wgs84: raw, capturedAt, accuracyMeters } : null
  }

  const native = coordinates(data.native_latitude, data.native_longitude)
  const wgs84 = (data.native_type?.WGS ? native : null) ?? coordinates(data.latitude, data.longitude)
  const gcj02 = (data.native_type?.GCJ ? native : null) ?? coordinates(data.corrected_latitude, data.corrected_longitude)
  if (wgs84 || gcj02) return { wgs84: wgs84 ?? raw ?? undefined, gcj02: gcj02 ?? undefined, capturedAt }
  return raw ? { wgs84: raw, capturedAt, accuracyMeters } : null
}

export type NavigationMap = "amap" | "apple" | "baidu"

export function parkingDirectionsURL(fix: PositionFix, map: NavigationMap): string | null {
  const gcj02 = map !== "apple" ? fix.gcj02 : undefined
  const point = gcj02 ?? fix.wgs84
  if (!point) return null
  const { latitude, longitude } = point
  const destination = `${latitude},${longitude}`
  switch (map) {
    case "amap":
      return `iosamap://path?sourceApplication=Tesla%20Key%20Pro&dlat=${latitude}&dlon=${longitude}&dev=${gcj02 ? 0 : 1}&t=2`
    case "baidu":
      return `baidumap://map/direction?origin=${encodeURIComponent("我的位置")}&destination=${destination}&coord_type=${gcj02 ? "gcj02" : "wgs84"}&mode=walking&src=ios.formeryears.teslakeypro`
    case "apple":
      return `https://maps.apple.com/directions?destination=${destination}&mode=walking`
  }
}
