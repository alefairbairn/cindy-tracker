export interface DayChange {
  athleteId: string
  date: string
  rounds: number
  updatedAt: string
  deleted?: boolean
}

export interface GoalChange {
  athleteId: string
  value: number
  updatedAt: string
}

export interface VaccinationChange {
  person: string
  date: string
  updatedAt: string
  deleted?: boolean
}

export interface PendingChanges {
  logs: DayChange[]
  goals: GoalChange[]
  vaccinations: VaccinationChange[]
}

export function emptyPending(): PendingChanges {
  return { logs: [], goals: [], vaccinations: [] }
}

export function withoutApplied(current: PendingChanges, sent: PendingChanges): PendingChanges {
  const logIds = new Set(sent.logs.map((log) => `${logKey(log.athleteId, log.date)}|${log.updatedAt}`))
  const goalIds = new Set(sent.goals.map((goal) => `${goal.athleteId}|${goal.updatedAt}`))
  const shotIds = new Set(sent.vaccinations.map((shot) => `${shot.person}|${shot.date}|${shot.updatedAt}`))
  return {
    logs: current.logs.filter((log) => !logIds.has(`${logKey(log.athleteId, log.date)}|${log.updatedAt}`)),
    goals: current.goals.filter((goal) => !goalIds.has(`${goal.athleteId}|${goal.updatedAt}`)),
    vaccinations: current.vaccinations.filter((shot) => !shotIds.has(`${shot.person}|${shot.date}|${shot.updatedAt}`)),
  }
}

export function logKey(athleteId: string, date: string): string {
  return `${athleteId}|${date}`
}

function recordOf(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function stampOf(value: unknown): { key: string; updatedAt: string } | null {
  const record = recordOf(value)
  if (!record || typeof record.athleteId !== 'string' || typeof record.date !== 'string') return null
  return {
    key: logKey(record.athleteId, record.date),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
  }
}

/**
 * Conserva cada entrada del servidor. Una pendiente reemplaza su clave solo si
 * su updatedAt es más nuevo. Una clave ausente no borra nada.
 */
export function applyPendingLogs(serverLogs: readonly unknown[], pending: readonly DayChange[]): readonly unknown[] {
  if (pending.length === 0) return serverLogs
  const newest = new Map<string, number>()
  serverLogs.forEach((item, index) => {
    const stamp = stampOf(item)
    if (!stamp) return
    const previous = newest.get(stamp.key)
    if (previous === undefined || stamp.updatedAt >= (stampOf(serverLogs[previous])?.updatedAt ?? '')) {
      newest.set(stamp.key, index)
    }
  })
  const next = [...serverLogs]
  let changed = false
  for (const entry of pending) {
    const key = logKey(entry.athleteId, entry.date)
    const index = newest.get(key)
    const stored = {
      athleteId: entry.athleteId,
      date: entry.date,
      rounds: entry.rounds,
      updatedAt: entry.updatedAt,
      ...(entry.deleted ? { deleted: true } : {}),
    }
    if (index === undefined) {
      next.push(stored)
      newest.set(key, next.length - 1)
      changed = true
      continue
    }
    const current = stampOf(next[index])
    if (current && entry.updatedAt > current.updatedAt) {
      next[index] = stored
      changed = true
    }
  }
  return changed ? next : serverLogs
}

export function applyPendingGoals(
  serverGoals: unknown,
  serverUpdatedAt: unknown,
  pending: readonly GoalChange[],
): { goals: unknown; goalsUpdatedAt: string; changed: boolean } {
  const updatedAt = typeof serverUpdatedAt === 'string' ? serverUpdatedAt : ''
  if (pending.length === 0) return { goals: serverGoals, goalsUpdatedAt: updatedAt, changed: false }
  const base = recordOf(serverGoals) ? { ...recordOf(serverGoals) } : {}
  let changed = false
  let nextUpdated = updatedAt
  for (const change of pending) {
    if (change.updatedAt <= updatedAt) continue
    base[change.athleteId] = change.value
    if (change.updatedAt > nextUpdated) nextUpdated = change.updatedAt
    changed = true
  }
  if (!changed) return { goals: serverGoals, goalsUpdatedAt: updatedAt, changed: false }
  return { goals: base, goalsUpdatedAt: nextUpdated, changed: true }
}

function shotStamp(value: unknown): { date: string; updatedAt: string } | null {
  const record = recordOf(value)
  if (!record || typeof record.date !== 'string') return null
  return { date: record.date, updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '' }
}

export function applyPendingVaccinations(
  server: unknown,
  pending: readonly VaccinationChange[],
): { vaccinations: unknown; changed: boolean } {
  if (pending.length === 0) return { vaccinations: server, changed: false }
  const base = recordOf(server) ? { ...recordOf(server) } : {}
  let changed = false
  for (const change of pending) {
    const current = Array.isArray(base[change.person]) ? [...(base[change.person] as unknown[])] : []
    let winner = -1
    current.forEach((item, index) => {
      const stamp = shotStamp(item)
      if (!stamp || stamp.date !== change.date) return
      if (winner < 0 || stamp.updatedAt >= (shotStamp(current[winner])?.updatedAt ?? '')) winner = index
    })
    const stored = {
      date: change.date,
      updatedAt: change.updatedAt,
      ...(change.deleted ? { deleted: true } : {}),
    }
    if (winner < 0) {
      current.push(stored)
      base[change.person] = current
      changed = true
      continue
    }
    const previous = shotStamp(current[winner])
    if (previous && change.updatedAt > previous.updatedAt) {
      current[winner] = stored
      base[change.person] = current
      changed = true
    }
  }
  if (!changed) return { vaccinations: server, changed: false }
  return { vaccinations: base, changed: true }
}

/** El objeto que vive en la columna jsonb, aunque venga envuelto en la fila de Supabase. */
export function locateBoardDocument(remoteBody: unknown): Record<string, unknown> {
  if (Array.isArray(remoteBody)) {
    const first = recordOf(remoteBody[0])
    if (first && 'logs' in first && !('athleteId' in first)) return locateBoardDocument(first.logs)
    return { logs: remoteBody }
  }
  const record = recordOf(remoteBody)
  if (!record) return { logs: [] }
  const nested = record.logs
  if (recordOf(nested) && 'logs' in (nested as object)) return locateBoardDocument(nested)
  return record
}

export function applyPendingDocument(
  remoteBody: unknown,
  pending: PendingChanges,
): { document: Record<string, unknown>; revision: number; changed: boolean } {
  const base = locateBoardDocument(remoteBody)
  const revision = typeof base.revision === 'number' && Number.isInteger(base.revision) && base.revision >= 0 ? base.revision : 0
  const serverLogs = Array.isArray(base.logs) ? base.logs : []
  const logs = applyPendingLogs(serverLogs, pending.logs)
  const goals = applyPendingGoals(base.goals, base.goalsUpdatedAt, pending.goals)
  const vaccinations = applyPendingVaccinations(base.vaccinations, pending.vaccinations)
  const changed = logs !== serverLogs || goals.changed || vaccinations.changed
  if (!changed) return { document: base, revision, changed: false }
  return {
    document: {
      ...base,
      logs,
      goals: goals.goals,
      goalsUpdatedAt: goals.goalsUpdatedAt,
      vaccinations: vaccinations.vaccinations,
    },
    revision,
    changed: true,
  }
}
