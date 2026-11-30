import type { Category } from "../client/infotainment"
import type { Msg } from "../client/dispatcher"

export type CarData = Partial<Record<Category, Msg>>
export interface CarSnapshot {
  vin: string
  car: CarData
  at: number | null
  times?: Partial<Record<Category, number>>
}

export const ST_CAR = "tesla_key.car.v1"
const ST_BACKGROUND_CAR = "tesla_key.background.car.v1"

export function loadCarSnapshot(vin: string, backgroundOnly = false): CarSnapshot | null {
  try {
    const background = Storage.get<CarSnapshot>(ST_BACKGROUND_CAR)
    const foreground = backgroundOnly ? null : Storage.get<CarSnapshot>(ST_CAR)
    const old = foreground?.vin === vin ? foreground : null
    if (background?.vin !== vin) return old
    if (!old) return background
    const car = { ...old.car }
    const times = { ...old.times }
    for (const category of Object.keys(background.car) as Category[]) {
      const at = background.times?.[category] ?? 0
      if (at > (times[category] ?? (car[category] ? old.at ?? 0 : 0))) {
        car[category] = background.car[category]
        times[category] = at
      }
    }
    return { vin, car, times, at: Math.max(old.at ?? 0, background.at ?? 0) || null }
  } catch {
    return null
  }
}

export function saveBackgroundCarReading(vin: string, category: Category, data: Msg, at: number): boolean {
  const previous = loadCarSnapshot(vin, true)
  if ((previous?.times?.[category] ?? 0) >= at) return false
  return Storage.set(ST_BACKGROUND_CAR, {
    vin,
    car: { ...previous?.car, [category]: data },
    times: { ...previous?.times, [category]: at },
    at: Math.max(previous?.at ?? 0, at),
  })
}
