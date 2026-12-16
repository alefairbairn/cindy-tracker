export const CHALLENGE_START = '2026-12-01'
export const CHALLENGE_END = '2026-12-31'

export const MIN_COUNTED_ROUNDS = 10
export const DEFAULT_ROUNDS = 12

export const APP_TITLE = 'Cindy Challenge'
export const APP_SUBTITLE = 'ft Russian Vaccination 💉'
export const TINCHO_NAME = 'Tincho'

export const ATHLETES = [
  { id: 'eloy', name: 'Pepe', goal: 25, plate: 'red' },
  { id: 'alejandro', name: 'Chule', goal: 20, plate: 'blue' },
  { id: 'martin', name: TINCHO_NAME, goal: 5, plate: 'violet', tagline: 'ft russian vaccination 💉' },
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

export function isRealDate(iso: string): boolean {
  if (!DAY.test(iso)) return false
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function isDecember2026(iso: string): boolean {
  return isRealDate(iso) && iso >= CHALLENGE_START && iso <= CHALLENGE_END
}

const COUNTED_MINIMUM: Record<AthleteId, number> = {
  eloy: MIN_COUNTED_ROUNDS,
  alejandro: MIN_COUNTED_ROUNDS,
  martin: 1,
}

export function countsAsDone(athleteId: AthleteId, rounds: number): boolean {
  return Number.isInteger(rounds) && rounds >= COUNTED_MINIMUM[athleteId]
}

export function calendarISO(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function todayISO(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const year = parts.find((part) => part.type === 'year')?.value ?? '0000'
  const month = parts.find((part) => part.type === 'month')?.value ?? '01'
  const day = parts.find((part) => part.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}

export function addDays(iso: string, delta: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + delta)
  return calendarISO(date)
}

export function defaultLogDate(now = new Date()): string {
  return todayISO(now)
}

/** Cada cuánto se revisa si el día de Buenos Aires ya cambió con la pestaña abierta. */
export const TODAY_ROLL_MS = 30_000

/** Fecha que hay que mostrar o guardar ahora. Si el día cambió, devuelve el nuevo. */
export function advanceToday(shown: string, now = new Date()): string {
  const next = todayISO(now)
  return next === shown ? shown : next
}

export type DayMark = 'done' | 'open' | 'today' | 'future'

export interface CalendarCell {
  date: string
  day: number
  mark: DayMark
  today: boolean
}

/** Hoy y los días pasados abren el registro a mano. El futuro no. */
export function canEditDay(date: string, today: string): boolean {
  return date <= today
}

/** Si el diálogo es el de hoy, la fecha se calcula al confirmar. */
export function dateForManualSave(editingToday: boolean, openedDate: string, now = new Date()): string {
  return editingToday ? todayISO(now) : openedDate
}

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const

export function monthOf(iso: string): string {
  return iso.slice(0, 7)
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(year, monthNumber - 1 + delta, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  return `${MONTH_NAMES[monthNumber - 1] ?? 'mes'} ${year}`
}

export function monthGrid(today: string, counted: ReadonlySet<string>, month = monthOf(today)): Array<CalendarCell | null> {
  const [year, monthNumber] = month.split('-').map(Number)
  const monthIndex = monthNumber - 1
  const first = new Date(year, monthIndex, 1)
  const days = new Date(year, monthNumber, 0).getDate()
  const lead = (first.getDay() + 6) % 7
  const cells: Array<CalendarCell | null> = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= days; day += 1) {
    const date = `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    let mark: DayMark
    if (date > today) mark = 'future'
    else if (counted.has(date)) mark = 'done'
    else if (date === today) mark = 'today'
    else mark = 'open'
    cells.push({ date, day, mark, today: date === today })
  }
  return cells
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
