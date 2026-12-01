import {
  CHALLENGE_END,
  CHALLENGE_START,
  addDays,
  goalOf,
  isDecember2026,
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

export function indexByDay(logs: DayLog[], athleteId: AthleteId): Map<string, DayLog> {
  const map = new Map<string, DayLog>()
  for (const log of logs) {
    if (log.athleteId !== athleteId) continue
    if (!isDecember2026(log.date) || !Number.isInteger(log.rounds) || log.rounds < 1) continue
    const previous = map.get(log.date)
    if (!previous || log.updatedAt >= previous.updatedAt) {
      map.set(log.date, log)
    }
  }
  return map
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
  let best = 0
  let current = 0
  for (let day = 1; day <= 31; day += 1) {
    const iso = `2026-12-${String(day).padStart(2, '0')}`
    if (dates.has(iso)) {
      current += 1
      if (current > best) best = current
    } else {
      current = 0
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
  if (today < CHALLENGE_START) return 0

  let cursor: string
  if (today > CHALLENGE_END) {
    cursor = CHALLENGE_END
    if (!dates.has(cursor)) return 0
  } else {
    cursor = today
    if (!dates.has(cursor)) {
      cursor = addDays(today, -1)
      if (cursor < CHALLENGE_START || !dates.has(cursor)) return 0
    }
  }

  let count = 0
  while (cursor >= CHALLENGE_START && dates.has(cursor)) {
    count += 1
    cursor = addDays(cursor, -1)
  }
  return count
}

export function athleteStats(logs: DayLog[], athleteId: AthleteId, today: string): AthleteStats {
  const map = indexByDay(logs, athleteId)
  const dates = new Set(map.keys())
  const history = [...map.values()].sort((a, b) => b.date.localeCompare(a.date))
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
  const eloy = indexByDay(logs, 'eloy').size
  const alejandro = indexByDay(logs, 'alejandro').size
  const eloyGoal = goalOf('eloy')
  const alejandroGoal = goalOf('alejandro')

  if (eloy === 0 && alejandro === 0) {
    return 'Ninguno arrancó. La pizarra está demasiado limpia.'
  }
  if (eloy >= eloyGoal && alejandro >= alejandroGoal) {
    return 'Las dos metas, adentro. Cierren el mes y dejen de mirar la pizarra.'
  }
  if (eloy >= eloyGoal) return 'Eloy ya llegó a las 25. Alejandro, te están mirando.'
  if (alejandro >= alejandroGoal) return 'Alejandro cerró las 20. Eloy, todavía te falta pizarra.'

  const eloyPercent = percentToward(eloy, eloyGoal)
  const alejandroPercent = percentToward(alejandro, alejandroGoal)
  if (eloyPercent === alejandroPercent) return 'Van parejos en porcentaje. Qué incómodo.'
  if (eloyPercent > alejandroPercent) {
    return 'Eloy va adelante en porcentaje. Alejandro, a las dominadas.'
  }
  return 'Alejandro va adelante en porcentaje. Eloy, no te duermas.'
}
