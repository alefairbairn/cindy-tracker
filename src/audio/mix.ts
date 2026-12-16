type MixNavigator = {
  audioSession?: { type: string }
  mediaSession?: {
    metadata: MediaMetadata | null
    setPositionState?: (state?: MediaPositionState | null) => void
  }
}

function mixNavigator(nav?: MixNavigator): MixNavigator | undefined {
  return nav ?? (typeof navigator === 'undefined' ? undefined : (navigator as MixNavigator))
}

/**
 * Android Chrome pauses YouTube Music when a media element takes audio focus.
 * An ambient session, set before any Web Audio node starts, asks Chrome and Safari to mix instead.
 */
export function preferAmbientSession(nav?: MixNavigator): void {
  const session = mixNavigator(nav)?.audioSession
  if (!session) return
  try {
    session.type = 'ambient'
  } catch {
    // El navegador puede rechazar el cambio mientras graba.
  }
}

export function releaseMediaSession(nav?: MixNavigator): void {
  const session = mixNavigator(nav)?.mediaSession
  if (!session) return
  try {
    session.metadata = null
  } catch {
    // No hay una sesión de medios que soltar.
  }
  try {
    session.setPositionState?.(null)
  } catch {
    // Algunos navegadores no aceptan un estado vacío.
  }
}

export function releaseTracks(stream: { getTracks: () => Array<{ stop: () => void }> } | null): void {
  stream?.getTracks().forEach((track) => track.stop())
}

let shared: AudioContext | null = null

export function sharedContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  preferAmbientSession()
  if (!shared) shared = new AudioContext()
  return shared
}

export function playTone(frequency: number, seconds: number): void {
  const audio = sharedContext()
  if (!audio) return
  void audio.resume().catch(() => {})
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'square'
  osc.frequency.value = frequency
  const now = audio.currentTime
  gain.gain.setValueAtTime(0.08, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + Math.max(seconds, 0.01))
  osc.connect(gain)
  gain.connect(audio.destination)
  osc.start(now)
  osc.stop(now + seconds)
}
