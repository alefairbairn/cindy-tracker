import { describe, expect, it } from 'vitest'
import { monthGrid } from './challenge.ts'
import {
  athleteStats,
  chalkComment,
  countedDates,
  monthStats,
  currentStreak,
  lastLoggedRounds,
  longestStreak,
  monthHighlights,
  percentToward,
} from './stats.ts'
import type { DayLog } from './logs.ts'

function log(partial: Partial<DayLog> & Pick<DayLog, 'athleteId' | 'date' | 'rounds'>): DayLog {
  return {
    updatedAt: '2026-12-01T12:00:00.000Z',
    ...partial,
  }
}

function datesOf(days: number[]): Set<string> {
  return new Set(days.map((day) => `2026-12-${String(day).padStart(2, '0')}`))
}

describe('porcentaje y rachas', () => {
  it('redondea el porcentaje de cada meta', () => {
    expect(percentToward(0, 25)).toBe(0)
    expect(percentToward(1, 25)).toBe(4)
    expect(percentToward(25, 25)).toBe(100)
    expect(percentToward(1, 20)).toBe(5)
    expect(percentToward(26, 20)).toBe(130)
    expect(percentToward(1, 0)).toBe(0)
  })

  it('corta la racha más larga en los huecos y cubre el mes entero', () => {
    expect(longestStreak(datesOf([1, 2, 3, 5, 6]))).toBe(3)
    expect(longestStreak(datesOf([1, 3, 4, 5, 6]))).toBe(4)
    expect(longestStreak(new Set(Array.from({ length: 31 }, (_, index) => {
      return `2026-12-${String(index + 1).padStart(2, '0')}`
    })))).toBe(31)
  })

  it('cuenta la racha actual con la gracia de hoy y sin noviembre', () => {
    expect(currentStreak(new Set(), '2026-12-05')).toBe(0)
    expect(currentStreak(datesOf([1]), '2026-12-01')).toBe(1)
    expect(currentStreak(datesOf([3, 4, 5]), '2026-12-05')).toBe(3)
    expect(currentStreak(datesOf([3, 4]), '2026-12-05')).toBe(2)
    expect(currentStreak(datesOf([3]), '2026-12-05')).toBe(0)
    expect(currentStreak(datesOf([3, 5]), '2026-12-05')).toBe(1)
    expect(currentStreak(datesOf([1, 2, 4]), '2026-12-04')).toBe(1)
    expect(currentStreak(datesOf([1, 2, 4]), '2026-12-05')).toBe(1)
    expect(currentStreak(datesOf([1, 2, 4]), '2026-12-06')).toBe(0)
    expect(currentStreak(new Set(['2026-11-30']), '2026-12-01')).toBe(0)
    expect(currentStreak(new Set(['2026-11-30', '2026-12-01']), '2026-12-01')).toBe(1)
    expect(currentStreak(datesOf([1]), '2026-11-30')).toBe(0)
    expect(currentStreak(datesOf([30, 31]), '2027-01-02')).toBe(0)
    expect(currentStreak(new Set(['2027-01-01', '2027-01-02']), '2027-01-02')).toBe(2)
    expect(currentStreak(datesOf([30]), '2027-01-02')).toBe(0)
    expect(currentStreak(datesOf(Array.from({ length: 31 }, (_, index) => index + 1)), '2026-12-31')).toBe(31)
  })

  it('cuenta días distintos de diciembre, no las rondas ni al otro', () => {
    const logs = [
      log({ athleteId: 'eloy', date: '2026-12-01', rounds: 15 }),
      log({ athleteId: 'eloy', date: '2026-12-01', rounds: 18, updatedAt: '2026-12-01T18:00:00.000Z' }),
      log({ athleteId: 'eloy', date: '2026-12-03', rounds: 10 }),
      log({ athleteId: 'alejandro', date: '2026-12-01', rounds: 21 }),
      log({ athleteId: 'eloy', date: '2026-11-30', rounds: 30 }),
      log({ athleteId: 'eloy', date: '2026-12-02', rounds: 9 }),
    ]
    const stats = athleteStats(logs, 'eloy', '2026-12-03')
    expect(stats.count).toBe(2)
    expect(lastLoggedRounds(logs, 'eloy')).toBe(10)
    expect(lastLoggedRounds([], 'alejandro')).toBe(12)
    expect(stats.goal).toBe(25)
    expect(stats.percent).toBe(8)
    expect(stats.totalRounds).toBe(28)
    expect(stats.bestRounds).toBe(18)
    expect(stats.currentStreak).toBe(1)
    expect(stats.longestStreak).toBe(1)
    expect(stats.history.map((item) => item.date)).toEqual(['2026-12-03', '2026-12-01'])
    expect(athleteStats(logs, 'alejandro', '2026-12-03').count).toBe(1)
  })

  it('comenta la pizarra según el porcentaje', () => {
    expect(chalkComment([])).toMatch(/Ninguno arrancó/)
    const tied = [
      log({ athleteId: 'eloy', date: '2026-12-01', rounds: 10 }),
      log({ athleteId: 'eloy', date: '2026-12-02', rounds: 10 }),
      log({ athleteId: 'eloy', date: '2026-12-03', rounds: 10 }),
      log({ athleteId: 'eloy', date: '2026-12-04', rounds: 10 }),
      log({ athleteId: 'eloy', date: '2026-12-05', rounds: 10 }),
      log({ athleteId: 'alejandro', date: '2026-12-01', rounds: 10 }),
      log({ athleteId: 'alejandro', date: '2026-12-02', rounds: 10 }),
      log({ athleteId: 'alejandro', date: '2026-12-03', rounds: 10 }),
      log({ athleteId: 'alejandro', date: '2026-12-04', rounds: 10 }),
    ]
    expect(chalkComment(tied)).toMatch(/parejos/)
    expect(chalkComment([log({ athleteId: 'eloy', date: '2026-12-01', rounds: 8 })])).toMatch(/Ninguno arrancó/)
    expect(chalkComment([log({ athleteId: 'eloy', date: '2026-12-01', rounds: 10 })])).toMatch(/Pepe va adelante/)
  })

  it('cuenta el mes, el récord y el último día hecho, e ignora la lápida', () => {
    const logs = [
      log({ athleteId: 'alejandro', date: '2026-12-01', rounds: 12, updatedAt: '2026-12-02T03:59:30.898Z' }),
      log({ athleteId: 'alejandro', date: '2026-12-03', rounds: 8 }),
      log({ athleteId: 'alejandro', date: '2026-12-04', rounds: 15 }),
      log({
        athleteId: 'alejandro',
        date: '2026-12-04',
        rounds: 0,
        deleted: true,
        updatedAt: '2026-12-05T10:00:00.000Z',
      }),
    ]
    expect([...countedDates(logs, 'alejandro', '2026-12')]).toEqual(['2026-12-01'])
    expect(monthHighlights(logs, 'alejandro', '2026-12')).toEqual({
      record: { date: '2026-12-01', rounds: 12 },
      last: { date: '2026-12-01', rounds: 12 },
    })
    expect(monthHighlights([], 'eloy', '2026-12')).toEqual({ record: null, last: null })
    expect(monthHighlights([log({ athleteId: 'eloy', date: '2026-12-02', rounds: 8 })], 'eloy', '2026-12')).toEqual({
      record: { date: '2026-12-02', rounds: 8 },
      last: null,
    })
    const tincho = [log({ athleteId: 'martin', date: '2026-12-08', rounds: 4 })]
    const tinchoCounted = countedDates(tincho, 'martin', '2026-12')
    expect([...tinchoCounted]).toEqual(['2026-12-08'])
    expect(tinchoCounted.size).toBe(1)
    expect(monthGrid('2026-12-08', tinchoCounted).find((cell) => cell?.date === '2026-12-08')?.mark).toBe('done')
    expect([...countedDates([log({ athleteId: 'eloy', date: '2026-12-08', rounds: 4 })], 'eloy', '2026-12')]).toEqual([])
    expect(monthStats(tincho, 'martin', '2026-12')).toEqual({ days: 1, rounds: 4 })
    expect(monthStats([log({ athleteId: 'eloy', date: '2026-12-08', rounds: 4 })], 'eloy', '2026-12')).toEqual({
      days: 0,
      rounds: 4,
    })
    expect(
      monthStats(
        [
          log({ athleteId: 'alejandro', date: '2026-11-03', rounds: 12 }),
          log({ athleteId: 'alejandro', date: '2026-12-01', rounds: 12 }),
          log({ athleteId: 'alejandro', date: '2026-12-02', rounds: 11 }),
        ],
        'alejandro',
        '2026-11',
      ),
    ).toEqual({ days: 1, rounds: 12 })
    expect(monthHighlights(tincho, 'martin', '2026-12')).toEqual({
      record: { date: '2026-12-08', rounds: 4 },
      last: null,
    })
    const tie = [
      log({ athleteId: 'eloy', date: '2026-12-02', rounds: 14 }),
      log({ athleteId: 'eloy', date: '2026-12-09', rounds: 14 }),
      log({ athleteId: 'eloy', date: '2026-12-11', rounds: 11 }),
    ]
    expect(monthHighlights(tie, 'eloy', '2026-12')).toEqual({
      record: { date: '2026-12-09', rounds: 14 },
      last: { date: '2026-12-11', rounds: 11 },
    })
  })
})
