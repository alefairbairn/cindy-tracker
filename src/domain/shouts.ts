import type { AthleteId } from './challenge.ts'

/** serie (como texto "2") -> URL pública. La clave de persona es el id, no el nombre. */
export type ShoutMap = Record<string, Record<string, string>>
export type ShoutTimes = Record<string, Record<string, string>>

export const EMPTY_SHOUTS: ShoutMap = {}
export const EMPTY_SHOUT_TIMES: ShoutTimes = {}

const SERIES = /^\d{1,2}$/
const HTTP = /^https?:\/\//

export function parseShoutMap(value: unknown): ShoutMap {
  if (!value || typeof value !== 'object') return {}
  const shouts: ShoutMap = {}
  for (const [person, seriesMap] of Object.entries(value as Record<string, unknown>)) {
    if (!seriesMap || typeof seriesMap !== 'object') continue
    const series: Record<string, string> = {}
    for (const [raw, url] of Object.entries(seriesMap as Record<string, unknown>)) {
      if (!SERIES.test(raw)) continue
      const number = Number(raw)
      if (number < 1 || number > 99) continue
      if (typeof url !== 'string' || !HTTP.test(url)) continue
      series[String(number)] = url
    }
    if (Object.keys(series).length > 0) shouts[person] = series
  }
  return shouts
}

export function parseShoutTimes(value: unknown): ShoutTimes {
  if (!value || typeof value !== 'object') return {}
  const times: ShoutTimes = {}
  for (const [person, seriesMap] of Object.entries(value as Record<string, unknown>)) {
    if (!seriesMap || typeof seriesMap !== 'object') continue
    const series: Record<string, string> = {}
    for (const [raw, stamp] of Object.entries(seriesMap as Record<string, unknown>)) {
      if (!SERIES.test(raw)) continue
      if (typeof stamp !== 'string' || stamp.trim().length === 0) continue
      series[String(Number(raw))] = stamp.trim()
    }
    if (Object.keys(series).length > 0) times[person] = series
  }
  return times
}

/**
 * Por persona y serie gana el `shoutTimes` más nuevo.
 * Si empatan, queda el remoto. Un lado sin marca pierde contra cualquiera que sí tenga.
 */
export function mergeShoutMaps(
  localShouts: ShoutMap,
  localTimes: ShoutTimes,
  remoteShouts: ShoutMap,
  remoteTimes: ShoutTimes,
): { shouts: ShoutMap; shoutTimes: ShoutTimes } {
  const people = new Set([
    ...Object.keys(localShouts),
    ...Object.keys(remoteShouts),
    ...Object.keys(localTimes),
    ...Object.keys(remoteTimes),
  ])
  const shouts: ShoutMap = {}
  const shoutTimes: ShoutTimes = {}
  for (const person of people) {
    const series = new Set([
      ...Object.keys(localShouts[person] ?? {}),
      ...Object.keys(remoteShouts[person] ?? {}),
    ])
    for (const number of series) {
      const localUrl = localShouts[person]?.[number]
      const remoteUrl = remoteShouts[person]?.[number]
      const localAt = localTimes[person]?.[number] ?? ''
      const remoteAt = remoteTimes[person]?.[number] ?? ''
      const pickRemote = remoteAt > localAt || (remoteAt === localAt && Boolean(remoteUrl))
      const url = pickRemote ? remoteUrl : localUrl
      const at = pickRemote ? remoteAt : localAt
      if (!url) continue
      shouts[person] = { ...shouts[person], [number]: url }
      if (at) shoutTimes[person] = { ...shoutTimes[person], [number]: at }
    }
  }
  return { shouts, shoutTimes }
}

export function shoutsEqual(left: ShoutMap, right: ShoutMap): boolean {
  return JSON.stringify(sortShouts(left)) === JSON.stringify(sortShouts(right))
}

export function shoutTimesEqual(left: ShoutTimes, right: ShoutTimes): boolean {
  return JSON.stringify(sortShouts(left)) === JSON.stringify(sortShouts(right))
}

function sortShouts(map: Record<string, Record<string, string>>): Record<string, Record<string, string>> {
  const people = Object.keys(map).sort()
  const sorted: Record<string, Record<string, string>> = {}
  for (const person of people) {
    const series = Object.keys(map[person] ?? {}).sort((a, b) => Number(a) - Number(b))
    sorted[person] = {}
    for (const number of series) sorted[person][number] = map[person][number]
  }
  return sorted
}

/** Todos marca a cada persona de la lista. Si no, solo las elegidas, en el orden de la lista. */
export function peopleForShout(todos: boolean, picked: readonly string[], everyone: readonly string[]): string[] {
  if (todos) return [...everyone]
  const chosen = new Set(picked)
  return everyone.filter((id) => chosen.has(id))
}

export function assignShout(
  shouts: ShoutMap,
  shoutTimes: ShoutTimes,
  people: readonly string[],
  series: number,
  url: string,
  updatedAt: string,
): { shouts: ShoutMap; shoutTimes: ShoutTimes } {
  const nextShouts: ShoutMap = { ...shouts }
  const nextTimes: ShoutTimes = { ...shoutTimes }
  const key = String(series)
  for (const person of people) {
    nextShouts[person] = { ...nextShouts[person], [key]: url }
    nextTimes[person] = { ...nextTimes[person], [key]: updatedAt }
  }
  return { shouts: nextShouts, shoutTimes: nextTimes }
}

/** URL a reproducir al arrancar la serie. La 2, si no hay grabación, usa el grito fijo. */
export function shoutForSeries(
  shouts: ShoutMap,
  person: AthleteId | string,
  series: number,
  fallbackSeries2: string | null,
): string | null {
  const assigned = shouts[person]?.[String(series)]
  if (assigned) return assigned
  if (series === 2) return fallbackSeries2
  return null
}

export interface RecorderFormat {
  mime: string
  ext: 'webm' | 'mp4'
  contentType: 'audio/webm' | 'audio/mp4'
}

/** Chrome prefiere webm. iOS Safari solo ofrece mp4. El content-type que se sube no lleva codecs. */
export function pickRecorderFormat(supported: (mime: string) => boolean): RecorderFormat {
  if (supported('audio/webm;codecs=opus')) {
    return { mime: 'audio/webm;codecs=opus', ext: 'webm', contentType: 'audio/webm' }
  }
  if (supported('audio/webm')) {
    return { mime: 'audio/webm', ext: 'webm', contentType: 'audio/webm' }
  }
  if (supported('audio/mp4')) {
    return { mime: 'audio/mp4', ext: 'mp4', contentType: 'audio/mp4' }
  }
  return { mime: '', ext: 'webm', contentType: 'audio/webm' }
}
