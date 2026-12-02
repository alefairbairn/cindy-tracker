import { sanitizeLog, sortLogs, type DayLog } from './logs.ts'

function keyOf(log: DayLog): string {
  return `${log.athleteId}|${log.date}`
}

function index(logs: DayLog[]): Map<string, DayLog> {
  const map = new Map<string, DayLog>()
  for (const log of logs) {
    const clean = sanitizeLog(log)
    if (!clean) continue
    const key = keyOf(clean)
    const previous = map.get(key)
    if (!previous || clean.updatedAt >= previous.updatedAt) map.set(key, clean)
  }
  return map
}

function same(left: DayLog | undefined, right: DayLog | undefined): boolean {
  if (!left && !right) return true
  if (!left || !right) return false
  return left.rounds === right.rounds && left.updatedAt === right.updatedAt && Boolean(left.deleted) === Boolean(right.deleted)
}

function newer(local: DayLog, remote: DayLog): DayLog {
  return local.updatedAt > remote.updatedAt ? local : remote
}

/**
 * Mezcla de tres vías por día (atleta + fecha).
 * `base` es la última pizarra que este teléfono sincronizó.
 * Si solo uno cambió desde esa base, gana ese cambio (incluye borrar).
 * Si los dos cambiaron el mismo día, gana el `updatedAt` más nuevo.
 * Si el timestamp empata, queda la copia remota.
 */
export function mergeSyncedBoard(base: DayLog[], local: DayLog[], remote: DayLog[]): DayLog[] {
  const baseMap = index(base)
  const localMap = index(local)
  const remoteMap = index(remote)
  const keys = new Set([...baseMap.keys(), ...localMap.keys(), ...remoteMap.keys()])
  const merged: DayLog[] = []

  for (const key of keys) {
    const baseLog = baseMap.get(key)
    const localLog = localMap.get(key)
    const remoteLog = remoteMap.get(key)
    if (same(localLog, remoteLog)) {
      if (localLog) merged.push(localLog)
      continue
    }
    if (same(localLog, baseLog)) {
      if (remoteLog) merged.push(remoteLog)
      continue
    }
    if (same(remoteLog, baseLog)) {
      if (localLog) merged.push(localLog)
      continue
    }
    if (localLog && remoteLog) merged.push(newer(localLog, remoteLog))
    else if (localLog) merged.push(localLog)
    else if (remoteLog) merged.push(remoteLog)
  }

  return sortLogs(merged)
}
