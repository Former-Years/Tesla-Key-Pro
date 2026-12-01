import { saveBackgroundCarReading } from "../core/car_snapshot"
import { loadPrivateKey, sessionKeysFor } from "../core/keystore"
import { readVehiclePositionFix, saveParkingPosition } from "../core/parking_position"
import { Domain } from "../core/proto_consts"
import { recordBackgroundSample, vehicleSample } from "../core/vehicle_samples"
import { Dispatcher, type MessageTransport } from "./dispatcher"
import { InfotainmentClient, type Category } from "./infotainment"

const READS: readonly (Category | "location")[] =
  ["charge", "location", "drive", "climate", "closures", "tire", "media", "update", "mediaDetail"]

export async function refreshBackgroundVehicle(
  transport: MessageTransport, vin: string, deadline: number, isCurrent: () => boolean,
): Promise<string[]> {
  if (typeof crypto.subtle === "undefined" || typeof Keychain === "undefined") throw Error("后台会话不可访问钥匙串或 WebCrypto")
  const key = loadPrivateKey()
  if (!key) throw Error("后台暂时无法读取本机钥匙")
  const dispatcher = new Dispatcher(transport, vin, sessionKeysFor(key))
  try {
    const timeout = Math.min(1800, deadline - Date.now())
    if (timeout < 300 || !isCurrent()) return []
    await dispatcher.startSession(Domain.INFOTAINMENT, timeout)
    const car = new InfotainmentClient(dispatcher)
    const updated: string[] = []
    for (const category of READS) {
      if (!transport.isConnected || !isCurrent() || deadline - Date.now() < 350) break
      const timeout = Math.min(1200, deadline - Date.now())
      try {
        if (category === "location") {
          const data = await car.locationState(timeout)
          if (!isCurrent()) break
          const fix = readVehiclePositionFix(data, Date.now())
          if (!fix) continue
          saveParkingPosition(vin, fix, true)
        } else {
          const data = await car.state(category, timeout)
          if (!isCurrent()) break
          const at = Date.now()
          if (!saveBackgroundCarReading(vin, category, data, at)) continue
          const sample = vehicleSample(vin, category, data, at)
          if (sample) recordBackgroundSample(sample)
        }
        updated.push(category)
      } catch {
        // A failed category must not discard data already saved from other categories.
      }
    }
    return updated
  } finally {
    dispatcher.dispose()
  }
}
