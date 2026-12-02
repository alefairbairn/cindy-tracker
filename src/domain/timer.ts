export const SESSION_MS = 20 * 60 * 1000
export const READY_MS = 5000

/** 5, 4, 3, 2, 1 from a start timestamp. Null when the 20 minutes should begin. */
export function readyCount(startedAt: number, now: number): number | null {
  const elapsed = now - startedAt
  if (elapsed < 0) return 5
  if (elapsed >= READY_MS) return null
  return 5 - Math.floor(elapsed / 1000)
}

export function workoutStart(readyStartedAt: number): number {
  return readyStartedAt + READY_MS
}

export function intervalMs(count: number): number {
  return SESSION_MS / count
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export interface TimerSnapshot {
  elapsedMs: number
  series: number
  remainingMs: number
  finished: boolean
}

export function timerSnapshot(input: {
  startedAt: number
  now: number
  pausedMs: number
  pausedAt: number | null
  count: number
}): TimerSnapshot {
  const frozenNow = input.pausedAt ?? input.now
  const elapsed = Math.min(SESSION_MS, Math.max(0, frozenNow - input.startedAt - input.pausedMs))
  const finished = elapsed >= SESSION_MS
  const interval = intervalMs(input.count)
  const series = finished ? input.count : Math.min(input.count, Math.floor(elapsed / interval) + 1)
  const into = interval === 0 ? 0 : elapsed % interval
  return {
    elapsedMs: elapsed,
    series,
    remainingMs: finished ? 0 : interval - into,
    finished,
  }
}

export function roundsAfterSession(outcome: 'finished' | 'cancelled', count: number): number | null {
  return outcome === 'finished' ? count : null
}
