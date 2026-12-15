import { describe, expect, it } from 'vitest'
import { applyPendingDocument, applyPendingLogs, type DayChange } from './sync.ts'

const stranger = {
  athleteId: 'stranger',
  date: '2026-12-08',
  rounds: 4,
  updatedAt: '2026-12-08T22:05:22.434Z',
  note: 'no tocar',
}

const chule = {
  athleteId: 'alejandro',
  date: '2026-12-08',
  rounds: 11,
  updatedAt: '2026-12-08T22:37:45.437Z',
}

const eloy = {
  athleteId: 'eloy',
  date: '2026-12-07',
  rounds: 13,
  updatedAt: '2026-12-08T00:00:25.586Z',
}

function mine(date: string, updatedAt: string, rounds = 12): DayChange {
  return { athleteId: 'eloy', date, rounds, updatedAt }
}

describe('applyPendingLogs', () => {
  it('un cliente atrasado que guarda un día no borra los otros ni atletas desconocidos', () => {
    const server = [stranger, chule, eloy]
    const next = applyPendingLogs(server, [mine('2026-12-09', '2026-12-09T14:57:44.000Z')])
    expect(next[0]).toBe(stranger)
    expect(next[1]).toBe(chule)
    expect(next[2]).toBe(eloy)
    expect(next).toHaveLength(4)
    expect(next[3]).toMatchObject({ athleteId: 'eloy', date: '2026-12-09', rounds: 12 })
  })

  it('una lápida más nueva borra solo su clave', () => {
    const tombstone: DayChange = {
      athleteId: 'alejandro',
      date: '2026-12-08',
      rounds: 0,
      updatedAt: '2026-12-09T15:00:00.000Z',
      deleted: true,
    }
    const next = applyPendingLogs([stranger, chule, eloy], [tombstone])
    expect(next[0]).toBe(stranger)
    expect(next[2]).toBe(eloy)
    expect(next[1]).toEqual({
      athleteId: 'alejandro',
      date: '2026-12-08',
      rounds: 0,
      updatedAt: '2026-12-09T15:00:00.000Z',
      deleted: true,
    })
  })

  it('un updatedAt viejo no pisa la entrada del servidor', () => {
    const stale: DayChange = { ...mine('2026-12-07', '2026-12-07T00:00:00.000Z', 9) }
    const next = applyPendingLogs([eloy, chule], [stale])
    expect(next[0]).toBe(eloy)
    expect(next[1]).toBe(chule)
  })
})

describe('applyPendingDocument', () => {
  it('dos clientes en días distintos se quedan con los dos', () => {
    const row = [{ id: 'board', logs: { logs: [chule], goals: { eloy: 25 }, revision: 55, goalsUpdatedAt: '2026-12-04T00:00:00.000Z', vaccinations: {} } }]
    const first = applyPendingDocument(row, {
      logs: [mine('2026-12-09', '2026-12-09T14:57:44.000Z')],
      goals: [],
      vaccinations: [],
      shouts: [],
    })
    const second = applyPendingDocument(
      { ...first.document, revision: 56 },
      {
        logs: [{ athleteId: 'martin', date: '2026-12-08', rounds: 4, updatedAt: '2026-12-08T22:05:22.434Z' }],
        goals: [],
        vaccinations: [],
        shouts: [],
      },
    )
    expect(second.document.logs).toEqual([
      chule,
      mine('2026-12-09', '2026-12-09T14:57:44.000Z'),
      { athleteId: 'martin', date: '2026-12-08', rounds: 4, updatedAt: '2026-12-08T22:05:22.434Z' },
    ])
    expect(second.document.goals).toEqual({ eloy: 25 })
  })
})
