export interface Coordinates {
  latitude: number
  longitude: number
}

export interface PositionFix extends Coordinates {
  capturedAt?: number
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
  native_type?: { WGS?: object }
  geo_latitude?: number
  geo_longitude?: number
  gps_as_of?: number
  estimated_gps_valid?: boolean
}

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

export function readVehiclePositionFix(data: VehicleLocationState, now: number): PositionFix | null {
  // Apple Maps 接收 WGS 坐标。中国区车机的 native 坐标可能是 GCJ。
  const nativeWgs = data.native_type?.WGS
    ? coordinates(data.native_latitude, data.native_longitude)
    : null
  const estimated = data.estimated_gps_valid === false ? null : nativeWgs ?? coordinates(data.latitude, data.longitude)
  const point = estimated ?? coordinates(data.geo_latitude, data.geo_longitude)
  if (!point) return null

  const asOf = data.gps_as_of
  const capturedAt = typeof asOf === "number"
    ? validFixTime(asOf < 10_000_000_000 ? asOf * 1000 : asOf, now)
    : undefined
  return { ...point, capturedAt }
}

export type NavigationMap = "amap" | "apple" | "baidu"

export function parkingDirectionsURL({ latitude, longitude }: Coordinates, map: NavigationMap): string {
  const destination = `${latitude},${longitude}`
  switch (map) {
    case "amap":
      // The vehicle position is WGS84. dev=1 asks AMap to convert it.
      return `iosamap://path?sourceApplication=Tesla%20Key%20Pro&dlat=${latitude}&dlon=${longitude}&dev=1&t=2`
    case "baidu":
      return `baidumap://map/direction?origin=${encodeURIComponent("我的位置")}&destination=${destination}&coord_type=wgs84&mode=walking&src=ios.formeryears.teslakeypro`
    case "apple":
      return `https://maps.apple.com/directions?destination=${destination}&mode=walking`
  }
}
