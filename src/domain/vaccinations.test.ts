import { describe, expect, it } from 'vitest'
import {
  activeVaccinations,
  clearVaccinations,
  mergeVaccinations,
  parseVaccinations,
  setVaccination,
} from './vaccinations.ts'

describe('vacunación', () => {
  it('un documento viejo no trae vacunas y solo guarda la fecha', () => {
    expect(parseVaccinations(undefined)).toEqual({})
    expect(
      parseVaccinations({
        martin: [{ date: '2026-12-12', time: '18:30', updatedAt: '2026-12-06T15:00:00.000Z' }],
      }),
    ).toEqual({
      martin: [{ date: '2026-12-12', updatedAt: '2026-12-06T15:00:00.000Z' }],
    })
  })

  it('mezcla días distintos, gana la marca más nueva y respeta la lápida', () => {
    const merged = mergeVaccinations(
      { martin: [{ date: '2026-12-12', updatedAt: '2026-12-06T12:00:00.000Z' }] },
      { martin: [{ date: '2026-12-20', updatedAt: '2026-12-07T13:00:00.000Z' }] },
    )
    expect(merged.martin.map((shot) => shot.date).sort()).toEqual(['2026-12-12', '2026-12-20'])

    const newer = mergeVaccinations(
      { martin: [{ date: '2026-12-12', updatedAt: '2026-12-06T12:00:00.000Z' }] },
      { martin: [{ date: '2026-12-12', updatedAt: '2026-12-07T15:00:00.000Z' }] },
    )
    expect(newer.martin).toEqual([{ date: '2026-12-12', updatedAt: '2026-12-07T15:00:00.000Z' }])

    const cleared = mergeVaccinations(
      { martin: [{ date: '2026-12-12', updatedAt: '2026-12-06T12:00:00.000Z' }] },
      { martin: [{ date: '2026-12-12', updatedAt: '2026-12-07T16:00:00.000Z', deleted: true }] },
    )
    expect(activeVaccinations(cleared.martin)).toEqual([])
  })

  it('elegir otro día apaga el anterior y volver a tocarlo lo borra', () => {
    const saved = setVaccination({}, 'martin', '2026-12-12', '2026-12-06T10:00:00.000Z')
    const moved = setVaccination(saved, 'martin', '2026-12-18', '2026-12-07T11:00:00.000Z')
    expect(activeVaccinations(mergeVaccinations(moved, {}).martin).map((shot) => shot.date)).toEqual(['2026-12-18'])
    const gone = clearVaccinations(moved, 'martin', '2026-12-07T12:00:00.000Z')
    expect(activeVaccinations(mergeVaccinations(gone, {}).martin)).toEqual([])
  })
})
