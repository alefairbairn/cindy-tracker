import {
  addDays,
  countsAsDone,
  goalOf,
  isRealDate,
  MIN_COUNTED_ROUNDS,
  type AthleteId,
} from './challenge.ts'
import type { DayLog } from './logs.ts'

export interface AthleteStats {
  count: number
  goal: number
  percent: number
  currentStreak: number
  longestStreak: number
  totalRounds: number
  bestRounds: number
  history: DayLog[]
}

export function indexByDay(logs: DayLog[], athleteId: AthleteId, month?: string): Map<string, DayLog> {
  const winners = new Map<string, DayLog>()
  for (const log of logs) {
    if (log.athleteId !== athleteId) continue
    if (!isRealDate(log.date)) continue
    if (!log.deleted && (!Number.isInteger(log.rounds) || log.rounds < 1)) continue
    if (month && !log.date.startsWith(`${month}-`)) continue
    const previous = winners.get(log.date)
    if (!previous || log.updatedAt >= previous.updatedAt) winners.set(log.date, log)
  }
  const map = new Map<string, DayLog>()
  for (const [date, log] of winners) {
    if (!log.deleted) map.set(date, log)
  }
  return map
}

export interface DayHighlight {
  date: string
  rounds: number
}

export function monthHighlights(
  logs: DayLog[],
  athleteId: AthleteId,
  month: string,
): { record: DayHighlight | null; last: DayHighlight | null } {
  const days = [...indexByDay(logs, athleteId, month).values()]
  let record: DayHighlight | null = null
  for (const log of days) {
    if (!record || log.rounds > record.rounds || (log.rounds === record.rounds && log.date > record.date)) {
      record = { date: log.date, rounds: log.rounds }
    }
  }
  const done = days
    .filter((log) => Number.isInteger(log.rounds) && log.rounds >= MIN_COUNTED_ROUNDS)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  const latest = done[0]
  return {
    record,
    last: latest ? { date: latest.date, rounds: latest.rounds } : null,
  }
}

export function monthStats(
  logs: DayLog[],
  athleteId: AthleteId,
  month: string,
): { days: number; rounds: number } {
  let rounds = 0
  for (const log of indexByDay(logs, athleteId, month).values()) rounds += log.rounds
  return { days: countedDates(logs, athleteId, month).size, rounds }
}

export function countedDates(logs: DayLog[], athleteId: AthleteId, month: string): Set<string> {
  const dates = new Set<string>()
  for (const log of indexByDay(logs, athleteId, month).values()) {
    if (countsAsDone(athleteId, log.rounds)) dates.add(log.date)
  }
  return dates
}

export function lastLoggedRounds(logs: DayLog[], athleteId: AthleteId): number {
  const latest = [...indexByDay(logs, athleteId).values()].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return a.updatedAt < b.updatedAt ? 1 : -1
  })[0]
  return latest?.rounds ?? 12
}

export function roundsForEdit(logs: DayLog[], athleteId: AthleteId, date: string): number {
  return indexByDay(logs, athleteId).get(date)?.rounds ?? lastLoggedRounds(logs, athleteId)
}

export function percentToward(count: number, goal: number): number {
  if (goal <= 0) return 0
  return Math.round((count / goal) * 100)
}

/**
 * Racha más larga: días calendario consecutivos de diciembre 2026 con Cindy.
 * Un hueco la corta. No mira meses vecinos.
 */
export function longestStreak(dates: ReadonlySet<string>): number {
  const byMonth = new Map<string, Set<number>>()
  for (const iso of dates) {
    if (!isRealDate(iso)) continue
    const month = iso.slice(0, 7)
    const day = Number(iso.slice(8))
    const days = byMonth.get(month) ?? new Set<number>()
    days.add(day)
    byMonth.set(month, days)
  }
  let best = 0
  for (const [month, days] of byMonth) {
    const [year, monthNumber] = month.split('-').map(Number)
    const length = new Date(year, monthNumber, 0).getDate()
    let current = 0
    for (let day = 1; day <= length; day += 1) {
      if (days.has(day)) {
        current += 1
        if (current > best) best = current
      } else {
        current = 0
      }
    }
  }
  return best
}

/**
 * Racha actual dentro de diciembre 2026.
 * Un día cuenta si ese atleta tiene al menos una Cindy anotada.
 * La racha no cruza hacia noviembre ni hacia enero.
 *
 * - Antes del 1/12/2026: 0.
 * - Durante el mes: si hoy está anotado, se cuenta hacia atrás hasta el primer hueco.
 *   Si hoy no está, se perdona solo hoy y se mira ayer (la racha sigue viva).
 *   Si ayer tampoco, es 0.
 * - Después del 31/12/2026: solo sigue si el 31 está anotado; si no, 0.
 */
export function currentStreak(dates: ReadonlySet<string>, today: string): number {
  if (!isRealDate(today)) return 0
  const month = today.slice(0, 7)
  const start = `${month}-01`
  const [year, monthNumber] = month.split('-').map(Number)
  const end = `${month}-${String(new Date(year, monthNumber, 0).getDate()).padStart(2, '0')}`

  let cursor = today
  if (today > end) {
    cursor = end
    if (!dates.has(cursor)) return 0
  } else if (!dates.has(cursor)) {
    cursor = addDays(today, -1)
    if (cursor < start || !dates.has(cursor)) return 0
  }

  let count = 0
  while (cursor >= start && dates.has(cursor)) {
    count += 1
    cursor = addDays(cursor, -1)
  }
  return count
}

export function athleteStats(logs: DayLog[], athleteId: AthleteId, today: string): AthleteStats {
  const month = today.slice(0, 7)
  const map = indexByDay(logs, athleteId, month)
  const dates = countedDates(logs, athleteId, month)
  const history = [...map.values()]
    .filter((log) => countsAsDone(athleteId, log.rounds))
    .sort((a, b) => b.date.localeCompare(a.date))
  let totalRounds = 0
  let bestRounds = 0
  for (const log of history) {
    totalRounds += log.rounds
    if (log.rounds > bestRounds) bestRounds = log.rounds
  }
  const count = dates.size
  const goal = goalOf(athleteId)
  return {
    count,
    goal,
    percent: percentToward(count, goal),
    currentStreak: currentStreak(dates, today),
    longestStreak: longestStreak(dates),
    totalRounds,
    bestRounds,
    history,
  }
}

export function chalkComment(logs: DayLog[]): string {
  const eloy = [...indexByDay(logs, 'eloy').values()].filter((log) => countsAsDone('eloy', log.rounds)).length
  const alejandro = [...indexByDay(logs, 'alejandro').values()].filter((log) => countsAsDone('alejandro', log.rounds)).length
  const eloyGoal = goalOf('eloy')
  const alejandroGoal = goalOf('alejandro')

  if (eloy === 0 && alejandro === 0) {
    return 'Ninguno arrancó. La pizarra está demasiado limpia.'
  }
  if (eloy >= eloyGoal && alejandro >= alejandroGoal) {
    return 'Las dos metas, adentro. Cierren el mes y dejen de mirar la pizarra.'
  }
  if (eloy >= eloyGoal) return 'Pepe ya llegó a las 25. Chule, te están mirando.'
  if (alejandro >= alejandroGoal) return 'Chule cerró las 20. Pepe, todavía te falta pizarra.'

  const eloyPercent = percentToward(eloy, eloyGoal)
  const alejandroPercent = percentToward(alejandro, alejandroGoal)
  if (eloyPercent === alejandroPercent) return 'Van parejos en porcentaje. Qué incómodo.'
  if (eloyPercent > alejandroPercent) return 'Pepe va adelante en porcentaje.'
  return 'Chule va adelante en porcentaje.'
}
