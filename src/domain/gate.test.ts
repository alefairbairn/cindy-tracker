import { describe, expect, it } from 'vitest'
import { codeMatches, fingerprint, isGateOpen } from './gate.ts'

describe('traba del código', () => {
  it('no deja entrar si el código esperado está vacío', () => {
    expect(codeMatches('algo', '')).toBe(false)
    expect(codeMatches('', '')).toBe(false)
    expect(isGateOpen('abc', '')).toBe(false)
  })

  it('compara recortando puntas y recuerda un fingerprint, no el código', () => {
    expect(codeMatches('  hola  ', 'hola')).toBe(true)
    expect(codeMatches('Hola', 'hola')).toBe(false)
    expect(fingerprint('hola')).toBe(fingerprint('hola'))
    expect(fingerprint('hola')).not.toBe(fingerprint('holb'))
    expect(fingerprint('hola')).toMatch(/^[0-9a-f]{8}$/)
    expect(isGateOpen(fingerprint('hola'), 'hola')).toBe(true)
    expect(isGateOpen(fingerprint('hola'), 'otro')).toBe(false)
    expect(isGateOpen(null, 'hola')).toBe(false)
  })
})
