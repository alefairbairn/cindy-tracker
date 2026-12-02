const shout =
  typeof Audio === 'undefined' ? null : new Audio(`${import.meta.env.BASE_URL}sounds/segundita.mp3`)
if (shout) shout.preload = 'auto'

/** Play and pause during the Empezar tap so iOS Safari allows the shout later. */
export function unlockShout(): void {
  if (!shout) return
  void shout.play().then(() => {
    shout.pause()
    shout.currentTime = 0
  }).catch(() => {
    // iOS puede rechazar el primer play; el gesto de Empezar igual deja el elemento listo.
  })
}

export function playShout(): void {
  if (!shout) return
  shout.currentTime = 0
  void shout.play().catch(() => {
    // Si el gesto no alcanzó a desbloquear el audio, el timer sigue igual.
  })
}
