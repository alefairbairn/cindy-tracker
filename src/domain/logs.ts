import { isDecember2026, type AthleteId } from './challenge.ts'

export interface DayLog {
  athleteId: AthleteId
  date: string
  rounds: number
  updatedAt: string
}

export type SaveDayError = 'date-out-of-range' | 'rounds-invalid' | 'date-taken'

const ATHLETE_IDS = new Set<AthleteId>(['eloy', 'alejandro'])
const EPOCH = '1970-01-01T00:00:00.000Z'

export function parseRoundsInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d{1,2}$/.test(trimmed)) return null
  return parseRoundsValue(Number(trimmed))
}

function parseRoundsValue(value: unknown): number | null {
  let rounds: number
  if (typeof value === 'number') rounds = value
  else if (typeof value === 'string' && /^\d{1,2}$/.test(value.trim())) rounds = Number(value.trim())
  else return null
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 99) return null
  return rounds
}

export function sanitizeLog(value: unknown): DayLog | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.athleteId !== 'string' || !ATHLETE_IDS.has(record.athleteId as AthleteId)) {
    return null
  }
  if (typeof record.date !== 'string' || !isDecember2026(record.date)) return null
  const rounds = parseRoundsValue(record.rounds)
  if (rounds === null) return null
  const updatedAt =
    typeof record.updatedAt === 'string' && record.updatedAt.trim().length > 0
      ? record.updatedAt.trim()
      : EPOCH
  return {
    athleteId: record.athleteId as AthleteId,
    date: record.date,
    rounds,
    updatedAt,
  }
}

function extractArray(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object' && 'logs' in value) {
    const logs = (value as { logs: unknown }).logs
    if (Array.isArray(logs)) return logs
  }
  return null
}

export function sortLogs(logs: DayLog[]): DayLog[] {
  return [...logs].sort((a, b) => {
    if (a.athleteId !== b.athleteId) return a.athleteId < b.athleteId ? -1 : 1
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    return a.updatedAt < b.updatedAt ? -1 : 1
  })
}

export function mergeLogs(left: DayLog[], right: DayLog[]): DayLog[] {
  const map = new Map<string, DayLog>()
  for (const log of [...left, ...right]) {
    const clean = sanitizeLog(log)
    if (!clean) continue
    const key = `${clean.athleteId}|${clean.date}`
    const previous = map.get(key)
    if (!previous || clean.updatedAt >= previous.updatedAt) map.set(key, clean)
  }
  return sortLogs([...map.values()])
}

export function parseLogList(value: unknown): DayLog[] {
  const raw = extractArray(value)
  if (!raw || raw.length > 5000) return []
  const sanitized: DayLog[] = []
  for (const item of raw) {
    const log = sanitizeLog(item)
    if (log) sanitized.push(log)
  }
  return mergeLogs(sanitized, [])
}

export function logsEqual(left: DayLog[], right: DayLog[]): boolean {
  const stamp = (logs: DayLog[]) =>
    sortLogs(logs)
      .map((log) => `${log.athleteId}|${log.date}|${log.rounds}|${log.updatedAt}`)
      .join('\n')
  return stamp(left) === stamp(right)
}

export function removeLog(logs: DayLog[], athleteId: AthleteId, date: string): DayLog[] {
  return sortLogs(logs.filter((log) => !(log.athleteId === athleteId && log.date === date)))
}

export function serializeBoard(logs: DayLog[]): string {
  return JSON.stringify({ logs: sortLogs(logs) }, null, 2)
}

export function saveDay(
  logs: DayLog[],
  input: {
    athleteId: AthleteId
    date: string
    rounds: number
    originalDate?: string | null
    now?: string
  },
): { ok: true; logs: DayLog[] } | { ok: false; error: SaveDayError } {
  if (!isDecember2026(input.date)) return { ok: false, error: 'date-out-of-range' }
  if (!Number.isInteger(input.rounds) || input.rounds < 1 || input.rounds > 99) {
    return { ok: false, error: 'rounds-invalid' }
  }

  const originalDate = input.originalDate ?? null
  if (originalDate && originalDate !== input.date) {
    const clash = logs.some((log) => log.athleteId === input.athleteId && log.date === input.date)
    if (clash) return { ok: false, error: 'date-taken' }
  }

  let next = logs
  if (originalDate && originalDate !== input.date) {
    next = removeLog(next, input.athleteId, originalDate)
  }

  const entry: DayLog = {
    athleteId: input.athleteId,
    date: input.date,
    rounds: input.rounds,
    updatedAt: input.now ?? new Date().toISOString(),
  }
  return { ok: true, logs: mergeLogs(next, [entry]) }
}
