import { describe, expect, it, vi } from 'vitest'
import { preferAmbientSession, releaseMediaSession, releaseTracks } from './mix.ts'

describe('mezcla con otra música', () => {
  it('pide una sesión ambiente para no pausar el resto', () => {
    const nav = { audioSession: { type: 'playback' } }
    preferAmbientSession(nav)
    expect(nav.audioSession.type).toBe('ambient')
  })

  it('suelta la sesión de medios y el micrófono', () => {
    const stopped = vi.fn()
    const nav = {
      mediaSession: { metadata: {} as MediaMetadata | null, setPositionState: vi.fn() },
    }
    releaseMediaSession(nav)
    expect(nav.mediaSession.metadata).toBeNull()
    expect(nav.mediaSession.setPositionState).toHaveBeenCalledWith(null)
    releaseTracks({ getTracks: () => [{ stop: stopped }] })
    expect(stopped).toHaveBeenCalledOnce()
  })
})
