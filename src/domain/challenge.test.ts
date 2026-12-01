import { describe, expect, it } from 'vitest'
import {
  addDays,
  ATHLETES,
  defaultLogDate,
  formatDay,
  isDecember2026,
  roundLabel,
  todayISO,
} from './challenge.ts'

describe('diciembre 2026', () => {
  it('guarda las metas de Eloy y Alejandro', () => {
    expect(ATHLETES.find((athlete) => athlete.id === 'eloy')).toMatchObject({
      goal: 25,
      plate: 'red',
    })
    expect(ATHLETES.find((athlete) => athlete.id === 'alejandro')).toMatchObject({
      goal: 20,
      plate: 'blue',
    })
  })

  it('acepta solo los 31 días del mes', () => {
    expect(isDecember2026('2026-12-01')).toBe(true)
    expect(isDecember2026('2026-12-31')).toBe(true)
    expect(isDecember2026('2026-11-30')).toBe(false)
    expect(isDecember2026('2027-01-01')).toBe(false)
    expect(isDecember2026('2026-12-32')).toBe(false)
    expect(isDecember2026('2026-12-1')).toBe(false)
  })

  it('arma la fecha local sin pasar por UTC', () => {
    expect(todayISO(new Date(2026, 11, 1, 0, 5))).toBe('2026-12-01')
    expect(todayISO(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(addDays('2026-12-01', 1)).toBe('2026-12-02')
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('clampa el día sugerido al mes del desafío', () => {
    expect(defaultLogDate(new Date(2026, 10, 30))).toBe('2026-12-01')
    expect(defaultLogDate(new Date(2026, 11, 14, 21, 0))).toBe('2026-12-14')
    expect(defaultLogDate(new Date(2027, 0, 2))).toBe('2026-12-31')
  })

  it('escribe el día en corto', () => {
    expect(formatDay('2026-12-01')).toBe('mar 1 dic')
    expect(formatDay('2026-12-31')).toBe('jue 31 dic')
    expect(roundLabel(1)).toBe('1 ronda')
    expect(roundLabel(18)).toBe('18 rondas')
  })
})
