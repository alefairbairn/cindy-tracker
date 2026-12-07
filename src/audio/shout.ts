export const SEGUNDITA_SRC = `${import.meta.env.BASE_URL}sounds/segundita.mp3`

const cache = new Map<string, HTMLAudioElement>()

function audioFor(url: string): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null
  const existing = cache.get(url)
  if (existing) return existing
  const created = new Audio(url)
  created.preload = 'auto'
  cache.set(url, created)
  return created
}

function unlockOne(url: string): void {
  const audio = audioFor(url)
  if (!audio) return
  void audio.play().then(() => {
    audio.pause()
    audio.currentTime = 0
  }).catch(() => {
    // iOS puede rechazar el primer play; el gesto igual deja el elemento listo.
  })
}

/** Play and pause during the Empezar tap so iOS Safari allows the shout later. */
export function unlockShout(): void {
  unlockOne(SEGUNDITA_SRC)
}

export function unlockUrls(urls: readonly string[]): void {
  for (const url of urls) unlockOne(url)
}

export function playUrl(url: string): void {
  const audio = audioFor(url)
  if (!audio) return
  audio.currentTime = 0
  void audio.play().catch(() => {
    // Si el gesto no alcanzó a desbloquear el audio, el timer sigue igual.
  })
}

export function playShout(): void {
  playUrl(SEGUNDITA_SRC)
}
