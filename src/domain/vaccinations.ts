import { isRealDate } from './challenge.ts'

export interface Vaccination {
  date: string
  updatedAt: string
  deleted?: boolean
}

export type Vaccinations = Record<string, Vaccination[]>

export function parseVaccinations(value: unknown): Vaccinations {
  if (!value || typeof value !== 'object') return {}
  const parsed: Vaccinations = {}
  for (const [person, entries] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(entries)) continue
    const clean: Vaccination[] = []
    for (const entry of entries) {
      const shot = sanitizeVaccination(entry)
      if (shot) clean.push(shot)
    }
    if (clean.length > 0) parsed[person] = clean
  }
  return parsed
}

function sanitizeVaccination(value: unknown): Vaccination | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.date !== 'string' || !isRealDate(record.date)) return null
  if (typeof record.updatedAt !== 'string' || record.updatedAt.trim().length === 0) return null
  return {
    date: record.date,
    updatedAt: record.updatedAt.trim(),
    ...(record.deleted === true ? { deleted: true } : {}),
  }
}

/** Por persona y día gana el updatedAt más nuevo. Empate: queda el remoto. Las lápidas se conservan. */
export function mergeVaccinations(local: Vaccinations, remote: Vaccinations): Vaccinations {
  const people = new Set([...Object.keys(local), ...Object.keys(remote)])
  const merged: Vaccinations = {}
  for (const person of people) {
    const byDate = new Map<string, { shot: Vaccination; remote: boolean }>()
    for (const shot of local[person] ?? []) remember(byDate, shot, false)
    for (const shot of remote[person] ?? []) remember(byDate, shot, true)
    const shots = [...byDate.values()].map((item) => item.shot)
    if (shots.length > 0) merged[person] = shots.sort((a, b) => (a.date < b.date ? -1 : 1))
  }
  return merged
}

function remember(map: Map<string, { shot: Vaccination; remote: boolean }>, shot: Vaccination, remote: boolean) {
  const previous = map.get(shot.date)
  if (!previous || shot.updatedAt > previous.shot.updatedAt) {
    map.set(shot.date, { shot, remote })
    return
  }
  if (shot.updatedAt === previous.shot.updatedAt && remote) map.set(shot.date, { shot, remote })
}

export function vaccinationsEqual(left: Vaccinations, right: Vaccinations): boolean {
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right))
}

function normalize(map: Vaccinations): Vaccinations {
  const people = Object.keys(map).sort()
  const sorted: Vaccinations = {}
  for (const person of people) {
    sorted[person] = [...(map[person] ?? [])].sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1
      return a.updatedAt < b.updatedAt ? -1 : 1
    })
  }
  return sorted
}

export function activeVaccinations(entries: readonly Vaccination[] | undefined): Vaccination[] {
  return (entries ?? []).filter((shot) => !shot.deleted)
}

export function setVaccination(current: Vaccinations, person: string, date: string, updatedAt: string): Vaccinations {
  const previous = current[person] ?? []
  const tombstones = activeVaccinations(previous)
    .filter((shot) => shot.date !== date)
    .map((shot) => ({ date: shot.date, updatedAt, deleted: true as const }))
  return { ...current, [person]: [...previous, ...tombstones, { date, updatedAt }] }
}

export function clearVaccinations(current: Vaccinations, person: string, updatedAt: string): Vaccinations {
  const previous = current[person] ?? []
  const tombstones = activeVaccinations(previous).map((shot) => ({
    date: shot.date,
    updatedAt,
    deleted: true as const,
  }))
  return { ...current, [person]: [...previous, ...tombstones] }
}
