import { describe, expect, it } from 'vitest'
import {
  assignShout,
  mergeShoutMaps,
  parseShoutMap,
  peopleForShout,
  pickRecorderFormat,
  shoutForSeries,
} from './shouts.ts'

const eloyTwo = 'https://example.supabase.co/storage/v1/object/public/shouts/eloy/serie-2-1.webm'
const aleThree = 'https://example.supabase.co/storage/v1/object/public/shouts/alejandro/serie-3-1.mp4'
const eloyTwoNewer = 'https://example.supabase.co/storage/v1/object/public/shouts/eloy/serie-2-2.webm'

describe('gritos', () => {
  it('un documento viejo sin el campo queda vacío', () => {
    expect(parseShoutMap(undefined)).toEqual({})
    expect(parseShoutMap({ eloy: { '2': 'ftp://no', '0': eloyTwo, '100': eloyTwo } })).toEqual({})
  })

  it('mezcla series distintas y no pisa la más nueva', () => {
    const merged = mergeShoutMaps(
      { eloy: { '2': eloyTwo } },
      { eloy: { '2': '2026-12-07T12:00:00.000Z' } },
      { alejandro: { '3': aleThree } },
      { alejandro: { '3': '2026-12-07T12:05:00.000Z' } },
    )
    expect(merged.shouts).toEqual({
      eloy: { '2': eloyTwo },
      alejandro: { '3': aleThree },
    })

    const raced = mergeShoutMaps(
      { eloy: { '2': eloyTwoNewer }, alejandro: { '3': aleThree } },
      { eloy: { '2': '2026-12-07T13:00:00.000Z' }, alejandro: { '3': '2026-12-07T12:05:00.000Z' } },
      { eloy: { '2': eloyTwo } },
      { eloy: { '2': '2026-12-07T12:00:00.000Z' } },
    )
    expect(raced.shouts.eloy['2']).toBe(eloyTwoNewer)
    expect(raced.shouts.alejandro['3']).toBe(aleThree)

    const olderLoses = mergeShoutMaps(
      { eloy: { '2': eloyTwo } },
      { eloy: { '2': '2026-12-07T12:00:00.000Z' } },
      { eloy: { '2': eloyTwoNewer } },
      { eloy: { '2': '2026-12-07T13:00:00.000Z' } },
    )
    expect(olderLoses.shouts.eloy['2']).toBe(eloyTwoNewer)
  })

  it('Todos usa la lista de personas, y cada elegido recibe la misma serie', () => {
    const everyone = ['eloy', 'alejandro', 'tincho']
    expect(peopleForShout(true, [], everyone)).toEqual(everyone)
    expect(peopleForShout(false, ['tincho', 'eloy'], everyone)).toEqual(['eloy', 'tincho'])
    const assigned = assignShout({}, {}, ['eloy', 'tincho'], 4, eloyTwo, '2026-12-07T15:00:00.000Z')
    expect(assigned.shouts).toEqual({
      eloy: { '4': eloyTwo },
      tincho: { '4': eloyTwo },
    })
    expect(assigned.shoutTimes.tincho['4']).toBe('2026-12-07T15:00:00.000Z')
  })

  it('al arrancar la serie usa el grito guardado, y la 2 cae al fijo', () => {
    const shouts = { eloy: { '3': aleThree } }
    expect(shoutForSeries(shouts, 'eloy', 3, 'segundita.mp3')).toBe(aleThree)
    expect(shoutForSeries(shouts, 'eloy', 2, 'segundita.mp3')).toBe('segundita.mp3')
    expect(shoutForSeries(shouts, 'eloy', 1, 'segundita.mp3')).toBeNull()
    expect(shoutForSeries({ eloy: { '2': eloyTwo } }, 'eloy', 2, 'segundita.mp3')).toBe(eloyTwo)
  })

  it('elige webm en Chrome y mp4 en iOS', () => {
    expect(pickRecorderFormat((mime) => mime.startsWith('audio/webm'))).toMatchObject({
      ext: 'webm',
      contentType: 'audio/webm',
    })
    expect(pickRecorderFormat((mime) => mime === 'audio/mp4')).toEqual({
      mime: 'audio/mp4',
      ext: 'mp4',
      contentType: 'audio/mp4',
    })
  })
})
