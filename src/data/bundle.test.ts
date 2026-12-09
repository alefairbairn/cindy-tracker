import { describe, expect, it } from 'vitest'
import { shouldReloadForBundle } from './bundle.ts'

describe('paquete publicado', () => {
  it('recarga solo si el HTML trae otro bundle', () => {
    const html = '<script type="module" src="/cindy-tracker/assets/index-NUEVO.js"></script>'
    expect(shouldReloadForBundle('/cindy-tracker/assets/index-VIEJO.js', html)).toBe(true)
    expect(shouldReloadForBundle('/cindy-tracker/assets/index-NUEVO.js', html)).toBe(false)
    expect(shouldReloadForBundle('/src/main.tsx', html)).toBe(false)
  })
})
