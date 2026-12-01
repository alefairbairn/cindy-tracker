export const CHALLENGE_START = '2026-12-01'
export const CHALLENGE_END = '2026-12-31'

export const ATHLETES = [
  { id: 'eloy', name: 'Eloy', goal: 25, plate: 'red' },
  { id: 'alejandro', name: 'Alejandro', goal: 20, plate: 'blue' },
] as const

export type Athlete = (typeof ATHLETES)[number]
export type AthleteId = Athlete['id']
export type PlateTone = Athlete['plate']

const DAY = /^\d{4}-\d{2}-\d{2}$/
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'] as const

export function athleteById(id: AthleteId): Athlete {
  const athlete = ATHLETES.find((item) => item.id === id)
  if (!athlete) {
    throw new Error(`Atleta desconocido: ${id}`)
  }
  return athlete
}

export function goalOf(id: AthleteId): number {
  return athleteById(id).goal
}

export function isDecember2026(iso: string): boolean {
  return DAY.test(iso) && iso >= CHALLENGE_START && iso <= CHALLENGE_END
}

export function todayISO(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(iso: string, delta: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + delta)
  return todayISO(date)
}

export function defaultLogDate(now = new Date()): string {
  const today = todayISO(now)
  if (today < CHALLENGE_START) return CHALLENGE_START
  if (today > CHALLENGE_END) return CHALLENGE_END
  return today
}

export function formatDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  const weekday = WEEKDAYS[date.getDay()] ?? 'día'
  return `${weekday} ${day} dic`
}

export function roundLabel(rounds: number): string {
  return rounds === 1 ? '1 ronda' : `${rounds} rondas`
}
