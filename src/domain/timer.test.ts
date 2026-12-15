import { describe, expect, it } from 'vitest'
import {
  COUNTDOWN_BEEP,
  cuesBetween,
  formatClock,
  intervalMs,
  READY_MS,
  readyCount,
  roundsAfterSession,
  SERIES_BEEP,
  SESSION_MS,
  timerSnapshot,
  workoutCues,
  workoutStart,
} from './timer.ts'
import { ATHLETES } from './challenge.ts'
import { shoutForSeries } from './shouts.ts'
import { saveDay } from './logs.ts'
import { roundsForEdit } from './stats.ts'
import type { DayLog } from './logs.ts'

describe('timer de 20 minutos', () => {
  it('parte los 20 minutos en intervalos iguales', () => {
    expect(intervalMs(12)).toBe(100_000)
    expect(formatClock(intervalMs(12))).toBe('1:40')
    expect(intervalMs(1)).toBe(SESSION_MS)
    expect(formatClock(90_100)).toBe('1:31')
  })

  it('calcula la serie desde el timestamp, también si hubo pausa', () => {
    const start = timerSnapshot({ startedAt: 1_000, now: 1_000, pausedMs: 0, pausedAt: null, count: 12 })
    expect(start.series).toBe(1)
    expect(start.remainingMs).toBe(100_000)
    expect(start.finished).toBe(false)

    const next = timerSnapshot({ startedAt: 0, now: 100_000, pausedMs: 0, pausedAt: null, count: 12 })
    expect(next.series).toBe(2)

    const paused = timerSnapshot({ startedAt: 0, now: 90_000, pausedMs: 0, pausedAt: 40_000, count: 12 })
    expect(paused.elapsedMs).toBe(40_000)
    expect(paused.series).toBe(1)

    const resumed = timerSnapshot({ startedAt: 0, now: 90_000, pausedMs: 50_000, pausedAt: null, count: 12 })
    expect(resumed.elapsedMs).toBe(40_000)
  })

  it('cuenta 5 segundos antes de arrancar los 20 minutos', () => {
    const start = 10_000
    expect(readyCount(start, start)).toBe(5)
    expect(readyCount(start, start + 999)).toBe(5)
    expect(readyCount(start, start + 1000)).toBe(4)
    expect(readyCount(start, start + 4000)).toBe(1)
    expect(readyCount(start, start + 4999)).toBe(1)
    expect(readyCount(start, start + READY_MS)).toBeNull()
    const began = workoutStart(start)
    expect(began - start).toBe(READY_MS)
    const opened = timerSnapshot({ startedAt: began, now: began, pausedMs: 0, pausedAt: null, count: 12 })
    expect(opened.series).toBe(1)
    expect(opened.finished).toBe(false)
    expect(roundsAfterSession('cancelled', 12)).toBeNull()
  })

  it('al terminar guarda las series elegidas y al cancelar no guarda', () => {
    const done = timerSnapshot({ startedAt: 0, now: SESSION_MS, pausedMs: 0, pausedAt: null, count: 12 })
    expect(done.finished).toBe(true)
    expect(done.series).toBe(12)
    expect(done.remainingMs).toBe(0)
    expect(roundsAfterSession('finished', 12)).toBe(12)
    expect(roundsAfterSession('cancelled', 12)).toBeNull()
    expect(roundsAfterSession('finished', 8)).toBe(8)
  })

  it('avisa 3-2-1 desde la serie 2 y deja un lugar para el grito en cada arranque', () => {
    expect(COUNTDOWN_BEEP).toEqual({ hz: 880, ms: 150 })
    expect(SERIES_BEEP).toEqual({ hz: 1320, ms: 500 })
    const start = intervalMs(12)
    const opening = cuesBetween(12, -1, start)
    expect(opening.map((cue) => cue.kind)).toEqual(['shout', 'tick', 'tick', 'tick', 'series', 'shout'])
    expect(opening.map((cue) => cue.at)).toEqual([0, start - 3000, start - 2000, start - 1000, start, start])
    const third = start * 2
    const next = cuesBetween(12, start, third)
    expect(next.map((cue) => cue.kind)).toEqual(['tick', 'tick', 'tick', 'series', 'shout'])
    expect(cuesBetween(12, -1, 2_999)).toEqual([{ at: 0, kind: 'shout', series: 1 }])
    expect(workoutCues(1)).toEqual([{ at: 0, kind: 'shout', series: 1 }])
    const shouts = workoutCues(12).filter((cue) => cue.kind === 'shout')
    expect(shouts).toHaveLength(12)
    expect(shouts[1]).toEqual({ at: start, kind: 'shout', series: 2 })
  })

  it('la serie 2 cae en la segundita para Pepe, Chule y Tincho si no hay grito', () => {
    expect(ATHLETES.map((athlete) => athlete.id)).toEqual(['eloy', 'alejandro', 'martin'])
    for (const athlete of ATHLETES) {
      expect(shoutForSeries({}, athlete.id, 2, 'segundita.mp3')).toBe('segundita.mp3')
      expect(shoutForSeries({}, athlete.id, 1, 'segundita.mp3')).toBeNull()
      expect(shoutForSeries({ [athlete.id]: { '3': 'https://example.com/grito.webm' } }, athlete.id, 3, 'segundita.mp3')).toBe(
        'https://example.com/grito.webm',
      )
    }
  })
})

describe('editar un día pasado', () => {
  const previous: DayLog = {
    athleteId: 'eloy',
    date: '2026-12-01',
    rounds: 6,
    updatedAt: '2026-12-01T10:00:00.000Z',
  }

  it('abre con las rondas de ese día, o con la última, o con 12', () => {
    expect(roundsForEdit([previous], 'eloy', '2026-12-01')).toBe(6)
    expect(roundsForEdit([previous], 'eloy', '2026-12-02')).toBe(6)
    expect(roundsForEdit([], 'alejandro', '2026-12-01')).toBe(12)
  })

  it('guardar ese día reemplaza las rondas', () => {
    const saved = saveDay([previous], {
      athleteId: 'eloy',
      date: '2026-12-01',
      rounds: 11,
      now: '2026-12-02T10:00:00.000Z',
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.logs).toEqual([
      { athleteId: 'eloy', date: '2026-12-01', rounds: 11, updatedAt: '2026-12-02T10:00:00.000Z' },
    ])
  })
})
