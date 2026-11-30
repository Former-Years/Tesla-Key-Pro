import { ClosureState, LockState, SleepStatus, UserPresence } from "./proto_consts"
import { bodyClosure, bodyLock, type BodyStatus } from "./widget_cmds"

export const NEAR_RSSI = -55
export const DEPARTURE_RSSI = -70
const REQUIRED_SAMPLES = 3
const MAX_SAMPLE_GAP_MS = 7000

export interface AwayLockSignal {
  at: number
  near: number
  far: number
}

export const initialAwayLockSignal: AwayLockSignal = { at: 0, near: 0, far: 0 }

export function isDepartureSignal(rssi: number | null): boolean {
  return rssi !== null && rssi >= -120 && rssi < DEPARTURE_RSSI
}

export function observeAwayLockSignal(signal: AwayLockSignal, rssi: number | null, at: number): AwayLockSignal {
  if (rssi === null || !Number.isFinite(rssi) || rssi < -120 || rssi >= 0) return initialAwayLockSignal
  const previous = at <= signal.at || at - signal.at > MAX_SAMPLE_GAP_MS ? initialAwayLockSignal : signal
  if (previous.near < REQUIRED_SAMPLES) {
    return { at, near: rssi >= NEAR_RSSI ? previous.near + 1 : 0, far: 0 }
  }
  return { at, near: previous.near, far: isDepartureSignal(rssi) ? Math.min(REQUIRED_SAMPLES, previous.far + 1) : 0 }
}

export function hasDeparture(signal: AwayLockSignal): boolean {
  return signal.far >= REQUIRED_SAMPLES
}

export interface ApproachSignal {
  armed: boolean
  at: number
  samples: number
}

export const initialApproachSignal: ApproachSignal = { armed: true, at: 0, samples: 0 }

export function isApproachSignal(rssi: number | null): boolean {
  return rssi !== null && rssi >= DEPARTURE_RSSI && rssi < 0
}

export function observeApproachSignal(signal: ApproachSignal, rssi: number | null, at: number): ApproachSignal {
  const matching = signal.armed ? isApproachSignal(rssi) : isDepartureSignal(rssi)
  const previous = at > signal.at && at - signal.at <= MAX_SAMPLE_GAP_MS ? signal.samples : 0
  const samples = matching ? Math.min(REQUIRED_SAMPLES, previous + 1) : 0
  if (!signal.armed && samples === REQUIRED_SAMPLES) return { ...initialApproachSignal, at }
  return { armed: signal.armed, at, samples }
}

export function hasApproach(signal: ApproachSignal): boolean {
  return signal.armed && signal.samples === REQUIRED_SAMPLES
}

export function canUnlockVehicle(status: BodyStatus | null): boolean {
  return status?.vehicleLockState === LockState.LOCKED && status.userPresence !== UserPresence.PRESENT
}

const CLOSURES = ["frontDriverDoor", "frontPassengerDoor", "rearDriverDoor", "rearPassengerDoor",
  "frontTrunk", "rearTrunk", "chargePort", "tonneau"]

export function canLockEmptyVehicle(status: BodyStatus): boolean {
  return status.vehicleSleepStatus === SleepStatus.AWAKE &&
    status.userPresence === UserPresence.NOT_PRESENT &&
    status.closureStatuses != null && bodyLock(status) === LockState.UNLOCKED &&
    CLOSURES.every(part => bodyClosure(status, part) === ClosureState.CLOSED)
}

export function isParked(drive: { shift_state?: { type?: string; P?: unknown }; speed?: unknown; speed_float?: unknown }): boolean {
  const shift = drive.shift_state
  const parked = shift?.type === "P" || (shift?.type === undefined && shift?.P != null)
  return parked && (drive.speed === undefined || drive.speed === 0) &&
    (drive.speed_float === undefined || drive.speed_float === 0)
}
