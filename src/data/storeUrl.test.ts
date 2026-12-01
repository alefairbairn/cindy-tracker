import { describe, expect, it } from 'vitest'
import { normalizeStoreUrl } from './storeUrl.ts'

describe('url del almacén', () => {
  it('acepta solo http(s) y descarta el resto', () => {
    expect(normalizeStoreUrl(undefined)).toBeNull()
    expect(normalizeStoreUrl('')).toBeNull()
    expect(normalizeStoreUrl('   ')).toBeNull()
    expect(normalizeStoreUrl('ftp://archivos.example/cindy')).toBeNull()
    expect(normalizeStoreUrl('no es una url')).toBeNull()
    expect(normalizeStoreUrl(' https://example.com/cindy ')).toBe('https://example.com/cindy')
    expect(normalizeStoreUrl('http://localhost:8787/logs')).toBe('http://localhost:8787/logs')
  })
})
