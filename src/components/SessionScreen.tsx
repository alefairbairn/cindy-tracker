import { useEffect, useRef, useState } from 'react'
import type { Athlete } from '../domain/challenge.ts'
import { formatClock, timerSnapshot, type TimerSnapshot } from '../domain/timer.ts'

type SessionMode =
  | { kind: 'plan'; rounds: number }
  | { kind: 'timer'; rounds: number; startedAt: number; pausedMs: number; pausedAt: number | null }

type WakeLock = { release: () => Promise<void> }

function cue() {
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.08, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.2)
    osc.onended = () => void ctx.close()
  } catch {
    // El beep es opcional si el navegador bloquea el audio.
  }
  try {
    navigator.vibrate?.(180)
  } catch {
    // Vibrar también es opcional.
  }
}

async function requestWakeLock(): Promise<WakeLock | null> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLock> }
    }
    return (await nav.wakeLock?.request('screen')) ?? null
  } catch {
    return null
  }
}

export function SessionScreen({
  athlete,
  today,
  initialRounds,
  onCancel,
  onFinish,
}: {
  athlete: Athlete
  today: string
  initialRounds: number
  onCancel: () => void
  onFinish: (rounds: number) => void
}) {
  const [mode, setMode] = useState<SessionMode>({ kind: 'plan', rounds: initialRounds })
  const [snap, setSnap] = useState<TimerSnapshot | null>(null)
  const modeRef = useRef(mode)
  const finishRef = useRef(onFinish)
  const timerStartedAt = mode.kind === 'timer' ? mode.startedAt : 0

  useEffect(() => {
    modeRef.current = mode
    finishRef.current = onFinish
  })

  useEffect(() => {
    if (timerStartedAt === 0) return
    const announced = { current: 0 }
    const saved = { current: false }
    let lock: WakeLock | null = null

    const acquire = () => {
      void requestWakeLock().then((sentinel) => {
        lock = sentinel
      })
    }

    const tick = () => {
      const current = modeRef.current
      if (current.kind !== 'timer' || current.startedAt !== timerStartedAt) return
      const next = timerSnapshot({
        startedAt: current.startedAt,
        now: Date.now(),
        pausedMs: current.pausedMs,
        pausedAt: current.pausedAt,
        count: current.rounds,
      })
      setSnap(next)
      if (!current.pausedAt && next.series > announced.current) {
        announced.current = next.series
        cue()
      }
      if (next.finished && !saved.current) {
        saved.current = true
        finishRef.current(current.rounds)
      }
    }

    acquire()
    tick()
    const id = window.setInterval(tick, 200)
    const onVisible = () => {
      const current = modeRef.current
      if (document.visibilityState === 'visible' && current.kind === 'timer' && current.pausedAt === null) {
        acquire()
      }
      tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [timerStartedAt])

  function shift(delta: number) {
    setMode((current) => {
      if (current.kind !== 'plan') return current
      return { ...current, rounds: Math.min(99, Math.max(1, current.rounds + delta)) }
    })
  }

  return (
    <div className="session" data-plate={athlete.plate} data-date={today}>
      {mode.kind === 'plan' ? (
        <div className="stepper session-stepper">
          <button type="button" className="step" aria-label="Menos" onClick={() => shift(-1)}>
            −
          </button>
          <p className="step-value">{mode.rounds}</p>
          <button type="button" className="step" aria-label="Más" onClick={() => shift(1)}>
            +
          </button>
          <button
            type="button"
            className="primary confirm"
            onClick={() =>
              setMode({
                kind: 'timer',
                rounds: mode.rounds,
                startedAt: Date.now(),
                pausedMs: 0,
                pausedAt: null,
              })
            }
          >
            Empezar
          </button>
        </div>
      ) : snap ? (
        <div className="timer">
          <p className="series">
            {snap.series}/{mode.rounds}
          </p>
          <p className="countdown">{formatClock(snap.remainingMs)}</p>
          <div className="timer-actions">
            <button
              type="button"
              className="step"
              onClick={() =>
                setMode((current) => {
                  if (current.kind !== 'timer') return current
                  if (current.pausedAt) {
                    return {
                      ...current,
                      pausedMs: current.pausedMs + (Date.now() - current.pausedAt),
                      pausedAt: null,
                    }
                  }
                  return { ...current, pausedAt: Date.now() }
                })
              }
            >
              {mode.pausedAt ? 'Seguir' : 'Pausa'}
            </button>
            <button type="button" className="step" onClick={onCancel}>
              Cancelar
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
