import { describe, expect, it } from 'vitest'
import { RevisionConflict, saveBoard, type BoardIO } from './board.ts'
import { applyPendingDocument } from '../domain/sync.ts'

const eloy = {
  athleteId: 'eloy',
  date: '2026-12-08',
  rounds: 13,
  updatedAt: '2026-12-08T22:37:03.938Z',
  extra: 'keep',
}

const goals = { eloy: 25, alejandro: 20, martin: 5 }
const vaccinations = { martin: [{ date: '2026-12-12', updatedAt: '2026-12-08T00:00:00.000Z' }] }
const goalsUpdatedAt = '2026-12-07T16:59:46.631Z'

describe('guardar un grito', () => {
  it('el PATCH solo cambia shouts y deja logs, metas y vacunas idénticos', () => {
    const logs = [eloy]
    const applied = applyPendingDocument(
      { logs, goals, goalsUpdatedAt, revision: 55, vaccinations },
      {
        logs: [],
        goals: [],
        vaccinations: [],
        shouts: [{ person: 'martin', series: 2, url: 'https://cdn.example/shouts/martin/serie-2.webm', updatedAt: '2026-12-09T16:00:00.000Z' }],
      },
    )
    expect(applied.changed).toBe(true)
    expect(applied.document.logs).toBe(logs)
    expect(applied.document.goals).toBe(goals)
    expect(applied.document.vaccinations).toBe(vaccinations)
    expect(applied.document.goalsUpdatedAt).toBe(goalsUpdatedAt)
    expect(applied.document.shouts).toEqual({
      martin: { '2': 'https://cdn.example/shouts/martin/serie-2.webm' },
    })
  })

  it('un día que llega en el medio se conserva al reintentar', async () => {
    const logs = [eloy]
    let revision = 55
    let document: Record<string, unknown> = { logs, goals, goalsUpdatedAt, revision, vaccinations }
    let raced = false
    const io: BoardIO = {
      readLocal: () => [],
      writeLocal: () => {},
      readRemote: async () => document,
      writeRemote: async (next, expected) => {
        if (!raced) {
          raced = true
          const concurrent = { athleteId: 'alejandro', date: '2026-12-09', rounds: 11, updatedAt: '2026-12-09T15:00:00.000Z' }
          document = { ...document, logs: [...logs, concurrent], revision: 56 }
          revision = 56
          throw new RevisionConflict()
        }
        if (expected !== revision) throw new RevisionConflict()
        expect(next.logs).toBe(document.logs)
        expect(next.goals).toBe(document.goals)
        expect(next.vaccinations).toBe(document.vaccinations)
        document = { ...next, revision: expected + 1 }
        revision = expected + 1
      },
    }
    const saved = await saveBoard(io, {
      logs: [],
      goals: [],
      vaccinations: [],
      shouts: [{ person: 'eloy', series: 4, url: 'https://cdn.example/shouts/eloy/serie-4.webm', updatedAt: '2026-12-09T16:01:00.000Z' }],
    })
    expect(saved.warning).toBeNull()
    expect(document.logs).toEqual([
      eloy,
      { athleteId: 'alejandro', date: '2026-12-09', rounds: 11, updatedAt: '2026-12-09T15:00:00.000Z' },
    ])
    expect(document.shouts).toEqual({ eloy: { '4': 'https://cdn.example/shouts/eloy/serie-4.webm' } })
    expect(saved.logs.map((log) => log.date).sort()).toEqual(['2026-12-08', '2026-12-09'])
  })
})
