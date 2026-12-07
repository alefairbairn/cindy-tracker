import { describe, expect, it, vi } from 'vitest'

describe('vacuna.mp3', () => {
  it('sale de public/sounds con la base del sitio', async () => {
    const { VACUNA_SRC } = await import('./shout.ts')
    expect(VACUNA_SRC).toBe(`${import.meta.env.BASE_URL}sounds/vacuna.mp3`)
  })

  it('un toque arranca desde cero y un rechazo no rompe', async () => {
    const created: FakeAudio[] = []

    class FakeAudio {
      preload = ''
      currentTime = 4
      src: string
      play = vi.fn(() => Promise.reject(new Error('blocked')))
      pause = vi.fn()

      constructor(src: string) {
        this.src = src
        created.push(this)
      }
    }

    vi.stubGlobal('Audio', FakeAudio)
    vi.resetModules()
    const { playVacuna } = await import('./shout.ts')
    const clip = created.find((audio) => audio.src.endsWith('sounds/vacuna.mp3'))
    expect(clip?.preload).toBe('auto')

    expect(() => playVacuna()).not.toThrow()
    expect(clip?.currentTime).toBe(0)
    expect(clip?.play).toHaveBeenCalledTimes(1)

    if (clip) clip.currentTime = 2.4
    playVacuna()
    expect(clip?.currentTime).toBe(0)
    expect(clip?.play).toHaveBeenCalledTimes(2)

    await Promise.resolve()
    vi.unstubAllGlobals()
    vi.resetModules()
  })
})
