import { describe, expect, it, vi } from 'vitest'

describe('vacuna.mp3', () => {
  it('sale de public/sounds con la base del sitio', async () => {
    const { VACUNA_SRC } = await import('./shout.ts')
    expect(VACUNA_SRC).toBe(`${import.meta.env.BASE_URL}sounds/vacuna.mp3`)
  })

  it('suena por Web Audio, vuelve a cero si se toca de nuevo y no usa un elemento de medios', async () => {
    const sources: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; buffer: unknown; onended: (() => void) | null }> = []
    const audioCalls: string[] = []
    class FakeAudio {
      constructor(src: string) {
        audioCalls.push(src)
      }
    }
    const ctx = {
      sampleRate: 8000,
      currentTime: 0,
      state: 'suspended',
      destination: {},
      resume: vi.fn(async () => {
        ctx.state = 'running'
      }),
      createBuffer: vi.fn(() => ({})),
      createBufferSource: vi.fn(() => {
        const source = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), buffer: null as unknown, onended: null as (() => void) | null }
        sources.push(source)
        return source
      }),
      decodeAudioData: vi.fn(async () => ({ duration: 4 })),
    }
    const metadata = vi.fn()
    vi.stubGlobal('navigator', { mediaSession: { set metadata(value: unknown) { metadata(value) } } })
    vi.stubGlobal('Audio', FakeAudio)
    vi.stubGlobal('AudioContext', function AudioContext() {
      return ctx
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })),
    )
    vi.resetModules()
    const { playVacuna } = await import('./shout.ts')

    expect(() => playVacuna()).not.toThrow()
    await vi.waitFor(() => expect(sources.length).toBeGreaterThan(0))
    const started = sources.filter((source) => source.start.mock.calls.length > 0)
    expect(started.length).toBeGreaterThan(0)
    expect(audioCalls).toEqual([])
    expect(metadata).not.toHaveBeenCalled()

    playVacuna()
    await vi.waitFor(() => expect(sources.filter((source) => source.buffer).length).toBeGreaterThan(1))
    expect(started[0]?.stop).toHaveBeenCalled()

    vi.unstubAllGlobals()
    vi.resetModules()
  })
})