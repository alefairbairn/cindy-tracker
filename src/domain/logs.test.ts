import { describe, expect, it } from 'vitest'
import {
  clearDay,
  DEFAULT_GOALS,
  logsEqual,
  mergeGoals,
  mergeLogs,
  parseBoardDocument,
  parseLogList,
  parseRoundsInput,
  removeLog,
  saveDay,
  serializeBoard,
  type BoardDocument,
  type DayLog,
} from './logs.ts'

const eloy: DayLog = {
  athleteId: 'eloy',
  date: '2026-12-02',
  rounds: 16,
  updatedAt: '2026-12-02T10:00:00.000Z',
}

const alejandro: DayLog = {
  athleteId: 'alejandro',
  date: '2026-12-02',
  rounds: 12,
  updatedAt: '2026-12-02T11:00:00.000Z',
}

describe('registros', () => {
  it('lee rondas enteras de 1 a 99', () => {
    expect(parseRoundsInput('1')).toBe(1)
    expect(parseRoundsInput(' 18 ')).toBe(18)
    expect(parseRoundsInput('99')).toBe(99)
    expect(parseRoundsInput('0')).toBeNull()
    expect(parseRoundsInput('100')).toBeNull()
    expect(parseRoundsInput('1.5')).toBeNull()
    expect(parseRoundsInput('')).toBeNull()
  })

  it('descarta basura y se queda con el día más nuevo', () => {
    const parsed = parseLogList({
      logs: [
        eloy,
        { ...eloy, rounds: 20, updatedAt: '2026-12-02T15:00:00.000Z' },
        { athleteId: 'otro', date: '2026-12-02', rounds: 10, updatedAt: eloy.updatedAt },
        { athleteId: 'eloy', date: '2026-02-31', rounds: 10, updatedAt: eloy.updatedAt },
        { athleteId: 'eloy', date: '2026-11-30', rounds: 10, updatedAt: eloy.updatedAt },
        { athleteId: 'eloy', date: '2026-12-03', rounds: 0, updatedAt: eloy.updatedAt },
        { athleteId: 'alejandro', date: '2026-12-04', rounds: '14', updatedAt: '' },
      ],
    })
    expect(parsed).toEqual([
      {
        athleteId: 'alejandro',
        date: '2026-12-04',
        rounds: 14,
        updatedAt: '1970-01-01T00:00:00.000Z',
      },
      { athleteId: 'eloy', date: '2026-11-30', rounds: 10, updatedAt: eloy.updatedAt },
      { ...eloy, rounds: 20, updatedAt: '2026-12-02T15:00:00.000Z' },
    ])
    expect(parseLogList({ nope: true })).toEqual([])
    expect(parseLogList(new Array(5001).fill(eloy))).toEqual([])
  })

  it('mezcla por día y gana el updatedAt más nuevo', () => {
    const older = { ...eloy, rounds: 9, updatedAt: '2026-12-02T08:00:00.000Z' }
    const newer = { ...eloy, rounds: 19, updatedAt: '2026-12-02T20:00:00.000Z' }
    expect(mergeLogs([older, alejandro], [newer])).toEqual([alejandro, newer])
    expect(logsEqual([newer, alejandro], [alejandro, newer])).toBe(true)
    expect(logsEqual([older], [newer])).toBe(false)
  })

  it('guarda, mueve y borra un día', () => {
    const created = saveDay([], {
      athleteId: 'eloy',
      date: '2026-12-01',
      rounds: 11,
      now: '2026-12-01T12:00:00.000Z',
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const updated = saveDay(created.logs, {
      athleteId: 'eloy',
      date: '2026-12-01',
      rounds: 14,
      originalDate: '2026-12-01',
      now: '2026-12-01T13:00:00.000Z',
    })
    expect(updated.ok && updated.logs[0]?.rounds).toBe(14)

    const moved = saveDay(created.logs, {
      athleteId: 'eloy',
      date: '2026-12-05',
      rounds: 11,
      originalDate: '2026-12-01',
      now: '2026-12-05T13:00:00.000Z',
    })
    expect(moved.ok && moved.logs.map((item) => item.date)).toEqual(['2026-12-05'])

    const blocked = saveDay([eloy], {
      athleteId: 'eloy',
      date: '2026-12-02',
      rounds: 8,
      originalDate: '2026-12-01',
    })
    expect(blocked).toEqual({ ok: false, error: 'date-taken' })
    expect(saveDay([], { athleteId: 'eloy', date: '2026-11-30', rounds: 5 }).ok).toBe(true)
    expect(saveDay([], { athleteId: 'eloy', date: '2026-02-31', rounds: 5 })).toEqual({
      ok: false,
      error: 'date-out-of-range',
    })
    expect(saveDay([], { athleteId: 'eloy', date: '2026-12-01', rounds: 0 })).toEqual({
      ok: false,
      error: 'rounds-invalid',
    })

    expect(removeLog([eloy, alejandro], 'eloy', '2026-12-02')).toEqual([alejandro])
  })

  it('serializa el tablero para pasarlo de teléfono', () => {
    const json = serializeBoard([eloy, alejandro])
    expect(parseLogList(JSON.parse(json) as unknown)).toEqual([alejandro, eloy])
  })

  it('lee un array viejo y también metas adentro del mismo jsonb', () => {
    const painted = {
      date: '2026-12-01',
      rounds: 12,
      athleteId: 'alejandro',
      updatedAt: '2026-12-02T03:59:30.898Z',
    }
    expect(parseBoardDocument([painted]).logs).toEqual([painted])
    expect(parseBoardDocument([painted]).goals).toEqual(DEFAULT_GOALS)
    const wrapped = parseBoardDocument([
      {
        logs: {
          logs: [painted],
          goals: { alejandro: 18, eloy: 30 },
          goalsUpdatedAt: '2026-12-02T12:00:00.000Z',
          revision: 4,
        },
      },
    ])
    expect(wrapped.logs).toEqual([painted])
    expect(wrapped.goals).toEqual({ alejandro: 18, eloy: 30, martin: 5 })
    expect(parseBoardDocument({ logs: [], goals: { eloy: 25, alejandro: 20 } }).goals).toEqual(DEFAULT_GOALS)
    expect(parseBoardDocument({ logs: [] }).vaccinations).toEqual({})
    expect(parseBoardDocument({ logs: [] }).shouts).toEqual({})
    expect(parseBoardDocument({ logs: [painted], shouts: { eloy: { '2': 'https://example.com/a.webm' } } }).shouts).toEqual({
      eloy: { '2': 'https://example.com/a.webm' },
    })
    expect(wrapped.goalsUpdatedAt).toBe('2026-12-02T12:00:00.000Z')
    expect(parseBoardDocument([painted]).revision).toBe(0)
    expect(wrapped.revision).toBe(4)
  })

  it('la meta más nueva gana entera', () => {
    const older: BoardDocument = {
      logs: [],
      goals: { eloy: 25, alejandro: 20, martin: 5 },
      goalsUpdatedAt: '2026-12-02T10:00:00.000Z',
      revision: 0,
      vaccinations: {},
      shouts: {},
      shoutTimes: {},
    }
    const newer: BoardDocument = {
      logs: [],
      goals: { eloy: 22, alejandro: 21, martin: 5 },
      goalsUpdatedAt: '2026-12-02T11:00:00.000Z',
      revision: 0,
      vaccinations: {},
      shouts: {},
      shoutTimes: {},
    }
    expect(mergeGoals(older, newer)).toEqual({
      goals: newer.goals,
      goalsUpdatedAt: newer.goalsUpdatedAt,
    })
    expect(mergeGoals(newer, older).goals).toEqual(newer.goals)
    expect(mergeGoals({ ...older, goalsUpdatedAt: '' }, newer).goalsUpdatedAt).toBe(newer.goalsUpdatedAt)
  })

  it('marcar un día como no hecho deja una lápida', () => {
    const cleared = clearDay([eloy], 'eloy', eloy.date, '2026-12-03T10:00:00.000Z')
    expect(cleared).toEqual([
      {
        athleteId: 'eloy',
        date: eloy.date,
        rounds: 0,
        updatedAt: '2026-12-03T10:00:00.000Z',
        deleted: true,
      },
    ])
    expect(logsEqual(cleared, [eloy])).toBe(false)
  })
})
