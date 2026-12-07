import { describe, expect, it } from 'vitest'
import { shoutObjectPath, shoutPublicUrl } from './shoutStorage.ts'
import { parseSupabaseBody, readSupabaseConfig, revisionFilter } from './supabase.ts'

const eloy = {
  athleteId: 'eloy',
  date: '2026-12-01',
  rounds: 15,
  updatedAt: '2026-12-01T12:00:00.000Z',
}

describe('supabase', () => {
  it('no configura nada si faltan las dos variables', () => {
    expect(readSupabaseConfig({})).toEqual({ config: null, warning: null })
  })

  it('avisa si la configuración está a medias', () => {
    const missingKey = readSupabaseConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co' })
    expect(missingKey.config).toBeNull()
    expect(missingKey.warning).toMatch(/VITE_SUPABASE_ANON_KEY/)
    const badUrl = readSupabaseConfig({
      VITE_SUPABASE_URL: 'no-es-url',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    })
    expect(badUrl.config).toBeNull()
  })

  it('acepta url y clave sin mostrar la clave en el aviso', () => {
    const result = readSupabaseConfig({
      VITE_SUPABASE_URL: ' https://example.supabase.co/ ',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    })
    expect(result.warning).toBeNull()
    expect(result.config?.url).toBe('https://example.supabase.co/')
    expect(result.config?.anonKey).toBe('test-anon-key')
  })

  it('arma la ruta pública del grito dentro del bucket', () => {
    expect(shoutObjectPath('eloy', 2, 10, 'webm')).toBe('eloy/serie-2-10.webm')
    expect(shoutPublicUrl('https://example.supabase.co/', 'eloy/serie-2-10.webm')).toBe(
      'https://example.supabase.co/storage/v1/object/public/shouts/eloy/serie-2-10.webm',
    )
  })

  it('filtra la revisión adentro del jsonb, también si todavía no existe', () => {
    expect(revisionFilter(0)).toBe('or=(logs->>revision.eq.0,logs->>revision.is.null)')
    expect(revisionFilter(4)).toBe('logs->>revision=eq.4')
  })

  it('lee la fila de Supabase, un objeto logs, o una pizarra vacía', () => {
    expect(parseSupabaseBody([])).toEqual([])
    expect(parseSupabaseBody([{ logs: [eloy] }])).toEqual([eloy])
    expect(parseSupabaseBody({ logs: [eloy] })).toEqual([eloy])
    expect(parseSupabaseBody([{ logs: [{ athleteId: 'otro' }] }])).toEqual([])
  })
})
