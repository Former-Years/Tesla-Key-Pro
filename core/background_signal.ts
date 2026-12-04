export const BG_SIGNAL = "tesla_key.background.signal.v1"

type Sample = { at: number; dbm: number }
type Outcome = "read" | "unsupported" | "timeout" | "error"
export type BackgroundSignal = {
  vin: string
  pairedAt?: number
  at: number
  state: Outcome
  sample?: Sample
}

export async function readBackgroundSignal(session: unknown): Promise<{ state: Outcome; sample?: Sample }> {
  // TestFlight may expose this before older runtimes and their type declarations do.
  const native = session as { readRSSI?: () => Promise<unknown> } | null
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = Symbol("RSSI timeout")
  try {
    if (typeof native?.readRSSI !== "function") return { state: "unsupported" }
    const value = await Promise.race([
      native.readRSSI(),
      new Promise<typeof timeout>(resolve => { timer = setTimeout(() => resolve(timeout), 750) }),
    ])
    if (value === timeout) return { state: "timeout" }
    const dbm = typeof value === "object" && value !== null ? (value as { rssi?: unknown }).rssi : value
    if (typeof dbm !== "number" || !Number.isFinite(dbm) || dbm < -120 || dbm >= 0) return { state: "error" }
    return { state: "read", sample: { at: Date.now(), dbm } }
  } catch {
    return { state: "error" }
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
