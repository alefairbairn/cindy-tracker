import { describe, expect, it } from 'vitest'
import { mergeSyncedBoard } from './sync.ts'
import type { DayLog } from './logs.ts'

function day(
  athleteId: DayLog['athleteId'],
  date: string,
  rounds: number,
  updatedAt: string,
): DayLog {
  return { athleteId, date, rounds, updatedAt }
}

const eloy = day('eloy', '2026-12-02', 10, '2026-12-02T10:00:00.000Z')
const ale = day('alejandro', '2026-12-03', 12, '2026-12-03T10:00:00.000Z')

describe('mergeSyncedBoard', () => {
  it('une días distintos que cargó cada teléfono', () => {
    expect(mergeSyncedBoard([], [eloy], [ale])).toEqual([ale, eloy])
  })

  it('deja el updatedAt más nuevo si los dos editaron el mismo día', () => {
    const local = { ...eloy, rounds: 18, updatedAt: '2026-12-02T18:00:00.000Z' }
    const remote = { ...eloy, rounds: 14, updatedAt: '2026-12-02T15:00:00.000Z' }
    expect(mergeSyncedBoard([eloy], [local], [remote])).toEqual([local])
    expect(mergeSyncedBoard([eloy], [remote], [local])).toEqual([local])
  })

  it('si el timestamp empata, queda la copia remota', () => {
    const local = { ...eloy, rounds: 11, updatedAt: eloy.updatedAt }
    const remote = { ...eloy, rounds: 16, updatedAt: eloy.updatedAt }
    expect(mergeSyncedBoard([], [local], [remote])).toEqual([remote])
  })

  it('propaga un borrado local si el otro no tocó ese día', () => {
    expect(mergeSyncedBoard([eloy, ale], [ale], [eloy, ale])).toEqual([ale])
  })

  it('propaga un borrado remoto si este teléfono no tocó ese día', () => {
    expect(mergeSyncedBoard([eloy, ale], [eloy, ale], [ale])).toEqual([ale])
  })

  it('si uno borró y el otro editó después, queda la edición', () => {
    const edited = { ...eloy, rounds: 20, updatedAt: '2026-12-02T19:00:00.000Z' }
    expect(mergeSyncedBoard([eloy], [], [edited])).toEqual([edited])
    expect(mergeSyncedBoard([eloy], [edited], [])).toEqual([edited])
  })

  it('una lápida más nueva gana aunque el otro teléfono no tenga base', () => {
    const tombstone = {
      ...eloy,
      rounds: 0,
      deleted: true,
      updatedAt: '2026-12-02T20:00:00.000Z',
    }
    expect(mergeSyncedBoard([], [tombstone], [eloy])).toEqual([tombstone])
    expect(mergeSyncedBoard([], [eloy], [tombstone])).toEqual([tombstone])
    const dropped = mergeSyncedBoard([], [eloy], [])
    expect(dropped).toEqual([eloy])
  })
})
