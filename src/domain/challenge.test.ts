import { describe, expect, it } from 'vitest'
import {
  addDays,
  ATHLETES,
  canEditDay,
  countsAsDone,
  dateForManualSave,
  defaultLogDate,
  formatDay,
  isRealDate,
  formatMonth,
  monthGrid,
  monthOf,
  shiftMonth,
  roundLabel,
  advanceToday,
  todayISO,
} from './challenge.ts'

describe('diciembre 2026', () => {
  it('muestra a Pepe y Chule sin cambiar los ids', () => {
    expect(ATHLETES.find((athlete) => athlete.id === 'eloy')).toMatchObject({
      name: 'Pepe',
      goal: 25,
      plate: 'red',
    })
    expect(ATHLETES.find((athlete) => athlete.id === 'alejandro')).toMatchObject({
      name: 'Chule',
      goal: 20,
      plate: 'blue',
    })
    expect(ATHLETES.find((athlete) => athlete.id === 'martin')).toMatchObject({
      name: 'Tincho',
      goal: 5,
      plate: 'violet',
    })
  })

  it('acepta cualquier fecha real y cuenta desde 10 rondas', () => {
    expect(isRealDate('2026-12-01')).toBe(true)
    expect(isRealDate('2026-11-30')).toBe(true)
    expect(isRealDate('2027-01-01')).toBe(true)
    expect(isRealDate('2026-02-31')).toBe(false)
    expect(isRealDate('2026-12-32')).toBe(false)
    expect(isRealDate('2026-12-1')).toBe(false)
    expect(countsAsDone('eloy', 10)).toBe(true)
    expect(countsAsDone('alejandro', 9)).toBe(false)
    expect(countsAsDone('martin', 1)).toBe(true)
    expect(countsAsDone('martin', 4)).toBe(true)
    expect(countsAsDone('martin', 0)).toBe(false)
  })

  it('arma la fecha en America/Buenos_Aires', () => {
    expect(todayISO(new Date('2026-12-01T03:05:00.000Z'))).toBe('2026-12-01')
    expect(todayISO(new Date('2026-12-01T02:30:00.000Z'))).toBe('2026-11-30')
    expect(todayISO(new Date('2026-12-02T03:59:30.898Z'))).toBe('2026-12-02')
    expect(advanceToday('2026-12-02', new Date('2026-12-03T02:59:59.000Z'))).toBe('2026-12-02')
    expect(advanceToday('2026-12-02', new Date('2026-12-03T03:00:00.000Z'))).toBe('2026-12-03')
    expect(advanceToday('2026-12-01', new Date('2026-12-02T23:51:10.467Z'))).toBe('2026-12-02')
    expect(todayISO(new Date('2026-12-08T00:00:25.586Z'))).toBe('2026-12-07')
    expect(todayISO(new Date('2026-12-08T00:03:00.000Z'))).toBe('2026-12-07')
    expect(todayISO(new Date('2026-12-07T15:00:00.000Z'))).toBe('2026-12-07')
    expect(todayISO(new Date('2026-12-07T23:59:30-03:00'))).toBe('2026-12-07')
    expect(todayISO(new Date('2026-12-08T03:00:00.000Z'))).toBe('2026-12-08')
    expect(addDays('2026-12-01', 1)).toBe('2026-12-02')
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('usa el día de hoy, en cualquier mes', () => {
    expect(defaultLogDate(new Date('2026-11-30T15:00:00.000Z'))).toBe('2026-11-30')
    expect(defaultLogDate(new Date('2026-12-15T00:30:00.000Z'))).toBe('2026-12-14')
    expect(defaultLogDate(new Date('2027-01-02T15:00:00.000Z'))).toBe('2027-01-02')
  })

  it('marca hechos, faltas, hoy y el futuro', () => {
    const grid = monthGrid('2026-12-02', new Set(['2026-12-01']))
    const byDay = new Map(grid.flatMap((cell) => (cell ? [[cell.day, cell.mark] as const] : [])))
    expect(byDay.get(1)).toBe('done')
    expect(byDay.get(2)).toBe('today')
    expect(byDay.get(3)).toBe('future')
    expect(grid.find((cell) => cell?.day === 2)?.today).toBe(true)
    expect(grid.find((cell) => cell?.day === 1)?.today).toBe(false)
    const missed = monthGrid('2026-12-03', new Set())
    expect(missed.find((cell) => cell?.day === 1)?.mark).toBe('open')
    expect(missed.find((cell) => cell?.day === 2)?.mark).toBe('open')
    const paintedToday = monthGrid('2026-12-02', new Set(['2026-12-02']))
    const todayCell = paintedToday.find((cell) => cell?.day === 2)
    expect(todayCell?.mark).toBe('done')
    expect(todayCell?.today).toBe(true)
    expect(paintedToday.find((cell) => cell?.day === 3)?.today).toBe(false)
  })

  it('cambia de mes sin pasar del mes de hoy', () => {
    expect(monthOf('2026-12-16')).toBe('2026-12')
    expect(shiftMonth('2026-12', -1)).toBe('2026-11')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(formatMonth('2026-12')).toBe('diciembre 2026')
    expect(formatMonth('2026-11')).toBe('noviembre 2026')
    const november = monthGrid('2026-12-16', new Set(['2026-11-02', '2026-12-01']), '2026-11')
    expect(november.find((cell) => cell?.date === '2026-11-02')?.mark).toBe('done')
    expect(november.find((cell) => cell?.date === '2026-12-01')).toBeUndefined()
    expect(november.every((cell) => !cell || cell.mark !== 'future')).toBe(true)
    const december = monthGrid('2026-12-16', new Set(['2026-12-01']))
    expect(december.find((cell) => cell?.date === '2026-12-01')?.mark).toBe('done')
    expect(december.find((cell) => cell?.date === '2026-12-16')?.mark).toBe('today')
    expect(december.find((cell) => cell?.date === '2026-12-17')?.mark).toBe('future')
  })

  it('hoy se anota a mano y la fecha se toma al guardar', () => {
    expect(canEditDay('2026-12-01', '2026-12-02')).toBe(true)
    expect(canEditDay('2026-12-02', '2026-12-02')).toBe(true)
    expect(canEditDay('2026-12-03', '2026-12-02')).toBe(false)
    expect(dateForManualSave(false, '2026-12-01', new Date('2026-12-03T03:00:00.000Z'))).toBe('2026-12-01')
    expect(dateForManualSave(true, '2026-12-02', new Date('2026-12-03T02:59:59.000Z'))).toBe('2026-12-02')
    expect(dateForManualSave(true, '2026-12-02', new Date('2026-12-03T03:00:00.000Z'))).toBe('2026-12-03')
  })

  it('escribe el día en corto', () => {
    expect(formatDay('2026-12-01')).toBe('mar 1 dic')
    expect(formatDay('2026-12-31')).toBe('jue 31 dic')
    expect(roundLabel(1)).toBe('1 ronda')
    expect(roundLabel(18)).toBe('18 rondas')
  })
})
