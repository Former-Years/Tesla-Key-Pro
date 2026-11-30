import { appendSample, emptyHistory, pruneHistory, dailyRecords, mergeDaily, type Sample, type HistoryData } from "../core/history"
import { backgroundSamples, clearBackgroundSamples } from "../core/vehicle_samples"

const KEY = "tesla_key.history.samples.v1"
type StoredHistory = HistoryData & { backgroundThrough?: Record<string, number>; clearedAt?: number }
let current: StoredHistory | undefined
const listeners = new Set<() => void>()

function append(data: StoredHistory, sample: Sample): StoredHistory {
  const full = appendSample(data.samples, sample, Infinity)
  if (full === data.samples) return data
  const excess = full.length - 6000
  return excess > 0
    ? { ...data, samples: full.slice(excess), daily: mergeDaily([...data.daily, ...dailyRecords(full.slice(0, excess))]) }
    : { ...data, samples: full }
}

export function history(): StoredHistory {
  if (!current) {
    try {
      const saved = Storage.get<Sample[] | StoredHistory>(KEY)
      current = Array.isArray(saved) ? { samples: saved, daily: [] }
        : saved && Array.isArray(saved.samples) && Array.isArray(saved.daily) ? saved : emptyHistory()
    } catch {
      current = emptyHistory()
    }
  }
  let next = current
  const through = { ...current.backgroundThrough }
  let received = false
  for (const sample of backgroundSamples()) {
    const key = sample.vin + ":" + sample.kind
    if (sample.at <= Math.max(through[key] ?? 0, current.clearedAt ?? 0)) continue
    next = append(next, sample)
    through[key] = sample.at
    received = true
  }
  // Save observations and their cursors together so an interrupted import can be retried.
  if (received) {
    next = { ...next, backgroundThrough: through }
    try { if (Storage.set(KEY, next)) current = next } catch (_) {}
  }
  return current
}

function save(next: StoredHistory): void {
  if (!Storage.set(KEY, next)) throw Error("无法保存行车统计")
  current = next
  for (const listener of [...listeners]) listener()
}

export function subscribeHistory(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function record(sample: Sample): void {
  try {
    const old = history()
    const next = append(old, sample)
    if (next !== old) save(next)
  } catch {
    // A history write failure must not interrupt vehicle controls.
  }
}

export function clearOldSamples(vin: string, cutoff: number): void {
  const old = history()
  const next = pruneHistory(old, vin, cutoff)
  if (next !== old) save({ ...old, ...next })
}

export function clearHistory(): void {
  save({ ...emptyHistory(), clearedAt: Date.now() })
  clearBackgroundSamples()
}
