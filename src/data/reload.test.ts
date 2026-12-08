import { describe, expect, it } from 'vitest'
import { commitSnapshot, loadBoard, shouldApplyRemoteSnapshot, type BoardIO } from './board.ts'
import { monthGrid, todayISO } from '../domain/challenge.ts'
import { parseBoardDocument, saveDay, type BoardDocument, type DayLog } from '../domain/logs.ts'
import { countedDates } from '../domain/stats.ts'

const OLD_LOGS = [
  { date: '2026-12-01', rounds: 12, athleteId: 'alejandro', updatedAt: '2026-12-02T23:58:56.644Z' },
  { date: '2026-12-02', rounds: 10, athleteId: 'alejandro', updatedAt: '2026-12-02T20:47:58.983Z' },
  { date: '2026-12-03', rounds: 12, athleteId: 'alejandro', updatedAt: '2026-12-03T15:55:22.473Z' },
  { date: '2026-12-05', rounds: 12, athleteId: 'alejandro', updatedAt: '2026-12-06T00:45:03.875Z' },
  { date: '2026-12-07', rounds: 13, athleteId: 'alejandro', updatedAt: '2026-12-07T15:12:45.287Z' },
  { date: '2026-12-01', rounds: 12, athleteId: 'eloy', updatedAt: '2026-12-02T23:51:10.467Z' },
  { date: '2026-12-02', rounds: 12, athleteId: 'eloy', updatedAt: '2026-12-04T23:09:31.574Z' },
  { date: '2026-12-03', rounds: 12, athleteId: 'eloy', updatedAt: '2026-12-04T23:09:34.258Z' },
  { date: '2026-12-04', rounds: 0, deleted: true, athleteId: 'eloy', updatedAt: '2026-12-04T23:15:35.066Z' },
  { date: '2026-12-05', rounds: 12, athleteId: 'eloy', updatedAt: '2026-12-06T00:44:58.516Z' },
]

const ROW = [
  {
    id: 'board',
    logs: {
      logs: [
        ...OLD_LOGS,
        { date: '2026-12-06', rounds: 12, athleteId: 'eloy', updatedAt: '2026-12-07T16:59:45.311Z' },
        { date: '2026-12-07', rounds: 13, athleteId: 'eloy', updatedAt: '2026-12-08T00:00:25.586Z' },
      ],
      goals: { eloy: 25, martin: 5, alejandro: 20 },
      revision: 29,
      goalsUpdatedAt: '2026-12-07T16:59:46.631Z',
      vaccinations: {},
    },
  },
]

const AT_2103 = new Date('2026-12-08T00:03:00.000Z')
const MIDDAY = new Date('2026-12-07T15:00:00.000Z')

function paint(logs: DayLog[], now: Date) {
  const today = todayISO(now)
  const counted = countedDates(logs, 'eloy', today.slice(0, 7))
  const marks = new Map(
    monthGrid(today, counted).flatMap((cell) => (cell ? [[cell.date, cell.mark] as const] : [])),
  )
  return { today, dec6: marks.get('2026-12-06'), dec7: marks.get('2026-12-07') }
}

function phone(localDocument: unknown, base: DayLog[]) {
  let stored = localDocument
  let syncBase = base
  const writes: BoardDocument[] = []
  const io: BoardIO = {
    readLocal: () => parseBoardDocument(stored).logs,
    writeLocal: (logs) => {
      stored = { ...parseBoardDocument(stored), logs }
    },
    readGoals: () => {
      const document = parseBoardDocument(stored)
      return { goals: document.goals, goalsUpdatedAt: document.goalsUpdatedAt }
    },
    writeGoals: (goals, goalsUpdatedAt) => {
      stored = { ...parseBoardDocument(stored), goals, goalsUpdatedAt }
    },
    readVaccinations: () => parseBoardDocument(stored).vaccinations,
    writeVaccinations: (vaccinations) => {
      stored = { ...parseBoardDocument(stored), vaccinations }
    },
    readBase: () => syncBase,
    writeBase: (logs) => {
      syncBase = logs
    },
    readRemote: async () => ROW,
    writeRemote: async (board) => {
      writes.push(board)
    },
  }
  return { io, writes }
}

describe('eloy 6 y 7 de diciembre', () => {
  it('a las 21:03 y al mediodía el calendario los pinta', () => {
    const logs = parseBoardDocument(ROW).logs
    expect(paint(logs, AT_2103)).toEqual({ today: '2026-12-07', dec6: 'done', dec7: 'done' })
    expect(paint(logs, MIDDAY)).toEqual({ today: '2026-12-07', dec6: 'done', dec7: 'done' })
    expect(paint(logs, new Date('2026-12-08T03:00:00.000Z')).dec6).toBe('done')
    expect(paint(logs, new Date('2026-12-08T03:00:00.000Z')).dec7).toBe('done')
  })

  it('cargarlos desde cero o desde la fila vieja no escribe y los deja', async () => {
    const fresh = phone(null, [])
    const first = await loadBoard(fresh.io)
    expect(paint(first.logs, AT_2103)).toMatchObject({ dec6: 'done', dec7: 'done' })
    expect(fresh.writes).toEqual([])

    const stale = phone(
      {
        logs: OLD_LOGS,
        goals: { eloy: 25, alejandro: 20 },
        revision: 20,
        goalsUpdatedAt: '2026-12-04T23:15:42.232Z',
      },
      parseBoardDocument(OLD_LOGS).logs,
    )
    const loaded = await loadBoard(stale.io)
    expect(paint(loaded.logs, AT_2103)).toMatchObject({ dec6: 'done', dec7: 'done' })
    expect(stale.writes).toEqual([])
  })

  it('la carga lenta no borra los días que la rápida ya incorporó', async () => {
    const env = phone(
      {
        logs: OLD_LOGS,
        goals: { eloy: 25, alejandro: 20 },
        revision: 20,
        goalsUpdatedAt: '2026-12-04T23:15:42.232Z',
      },
      parseBoardDocument(OLD_LOGS).logs,
    )
    const waiting: Array<(body: unknown) => void> = []
    env.io.readRemote = () => new Promise((resolve) => waiting.push(resolve))

    const mount = loadBoard(env.io)
    const focus = loadBoard(env.io)
    await Promise.resolve()
    expect(waiting).toHaveLength(2)

    waiting[1](ROW)
    const focusSnap = await focus
    expect(paint(focusSnap.logs, AT_2103)).toMatchObject({ dec6: 'done', dec7: 'done' })
    commitSnapshot(env.io, focusSnap)

    waiting[0](ROW)
    const mountSnap = await mount
    expect(paint(mountSnap.logs, AT_2103)).toEqual({ today: '2026-12-07', dec6: 'done', dec7: 'done' })
    expect(env.writes).toEqual([])
  })

  it('el timer de las 21:00 cae en el 7, y el refresco anterior no se aplica', () => {
    const now = new Date('2026-12-08T00:00:25.586Z')
    expect(todayISO(now)).toBe('2026-12-07')
    const saved = saveDay(parseBoardDocument(OLD_LOGS).logs, {
      athleteId: 'eloy',
      date: todayISO(now),
      rounds: 13,
      now: now.toISOString(),
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(paint(saved.logs, AT_2103).dec7).toBe('done')
    expect(
      shouldApplyRemoteSnapshot({
        ticket: 1,
        epoch: 2,
        saving: false,
        seenRevision: 29,
        nextRevision: 28,
      }),
    ).toBe(false)
    expect(
      shouldApplyRemoteSnapshot({
        ticket: 2,
        epoch: 2,
        saving: false,
        seenRevision: 29,
        nextRevision: 29,
      }),
    ).toBe(true)
  })
})
