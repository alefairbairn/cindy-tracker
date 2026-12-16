import { preferAmbientSession, sharedContext } from './mix.ts'

export const SEGUNDITA_SRC = `${import.meta.env.BASE_URL}sounds/segundita.mp3`
export const VACUNA_SRC = `${import.meta.env.BASE_URL}sounds/vacuna.mp3`

const buffers = new Map<string, AudioBuffer>()
const loading = new Map<string, Promise<AudioBuffer | null>>()
const playing = new Map<string, AudioBufferSourceNode>()
const playToken = new Map<string, number>()

function loadBuffer(url: string): Promise<AudioBuffer | null> {
  const cached = buffers.get(url)
  if (cached) return Promise.resolve(cached)
  const pending = loading.get(url)
  if (pending) return pending
  const audio = sharedContext()
  if (!audio) return Promise.resolve(null)
  const request = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`GET ${response.status}`)
      return response.arrayBuffer()
    })
    .then((bytes) => audio.decodeAudioData(bytes))
    .then((buffer) => {
      buffers.set(url, buffer)
      loading.delete(url)
      return buffer
    })
    .catch(() => {
      loading.delete(url)
      return null
    })
  loading.set(url, request)
  return request
}

function startBuffer(url: string, buffer: AudioBuffer, token: number): void {
  if (playToken.get(url) !== token) return
  const audio = sharedContext()
  if (!audio) return
  try {
    playing.get(url)?.stop()
  } catch {
    // La fuente anterior ya terminó.
  }
  const source = audio.createBufferSource()
  source.buffer = buffer
  source.connect(audio.destination)
  source.onended = () => {
    if (playing.get(url) === source) playing.delete(url)
  }
  playing.set(url, source)
  source.start()
}

/** Resume the shared context during a tap so later shouts are allowed on iOS. */
export function unlockAudio(urls: readonly string[] = []): void {
  preferAmbientSession()
  const audio = sharedContext()
  if (!audio) return
  void audio.resume().catch(() => {})
  try {
    const silence = audio.createBuffer(1, 1, audio.sampleRate)
    const source = audio.createBufferSource()
    source.buffer = silence
    source.connect(audio.destination)
    source.start()
  } catch {
    // El silencio de desbloqueo es opcional.
  }
  for (const url of urls) void loadBuffer(url)
}

export function unlockShout(): void {
  unlockAudio([SEGUNDITA_SRC])
}

export function unlockUrls(urls: readonly string[]): void {
  unlockAudio(urls)
}

export function playUrl(url: string): void {
  preferAmbientSession()
  const audio = sharedContext()
  if (!audio) return
  void audio.resume().catch(() => {})
  const token = (playToken.get(url) ?? 0) + 1
  playToken.set(url, token)
  const cached = buffers.get(url)
  if (cached) {
    startBuffer(url, cached, token)
    return
  }
  void loadBuffer(url).then((buffer) => {
    if (buffer) startBuffer(url, buffer, token)
  })
}

export function playShout(): void {
  playUrl(SEGUNDITA_SRC)
}

/** Play the vaccination clip on the button tap. A second tap restarts from the beginning. */
export function playVacuna(): void {
  playUrl(VACUNA_SRC)
}
