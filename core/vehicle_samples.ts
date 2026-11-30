import type { Category } from "../client/infotainment"
import type { Msg } from "../client/dispatcher"
import { appendSample, type Sample } from "./history"

const ST_BACKGROUND_SAMPLES = "tesla_key.background.samples.v1"

export function vehicleSample(vin: string, category: Category, data: Msg, at: number): Sample | null {
  if (category === "charge") {
    return { vin, at, source: "ble", kind: "charge", soc: data.battery_level,
      range: typeof data.battery_range === "number" ? data.battery_range * 1.609344 : undefined,
      added: data.charge_energy_added, charging: data.charging_state?.type === "Charging" }
  }
  if (category === "drive") {
    const odometer = data.odometer_in_hundredths_of_a_mile
    return { vin, at, source: "ble", kind: "odometer",
      km: typeof odometer === "number" ? odometer / 100 * 1.609344 : undefined }
  }
  return null
}

export function backgroundSamples(): Sample[] {
  try {
    const value = Storage.get<Sample[]>(ST_BACKGROUND_SAMPLES)
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

export function recordBackgroundSample(sample: Sample): boolean {
  const previous = backgroundSamples()
  const next = appendSample(previous, sample)
  return next === previous || Storage.set(ST_BACKGROUND_SAMPLES, next)
}

export function clearBackgroundSamples(): void {
  Storage.remove(ST_BACKGROUND_SAMPLES)
}
