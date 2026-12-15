import { useEffect, useRef, useState } from 'react'
import { playUrl, SEGUNDITA_SRC, unlockShout, unlockUrls } from '../audio/shout.ts'
import type { Athlete } from '../domain/challenge.ts'
import { shoutForSeries, type ShoutMap } from '../domain/shouts.ts'
import {
  COUNTDOWN_BEEP,
  cuesBetween,
  formatClock,
  readyCount,
  SERIES_BEEP,
  timerSnapshot,
  workoutStart,
  type TimerSnapshot,
} from '../domain/timer.ts'

type SessionMode =
  | { kind: 'plan'; rounds: number }
  | { kind: 'ready'; rounds: number; startedAt: number }
  | { kind: 'timer'; rounds: number; startedAt: number; pausedMs: number; pausedAt: number | null }

type WakeLock = { release: () => Promise<void> }

function tone(frequency: number, seconds: number) {
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = frequency
    gain.gain.setValueAtTime(0.08, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + seconds)
    osc.onended = () => void ctx.close()
  } catch {
    // El beep es opcional si el navegador bloquea el audio.
  }
}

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
  shouts,
  onCancel,
  onFinish,
}: {
  athlete: Athlete
  today: string
  initialRounds: number
  shouts: ShoutMap
  onCancel: () => void
  onFinish: (rounds: number) => void
}) {
  const [mode, setMode] = useState<SessionMode>({ kind: 'plan', rounds: initialRounds })
  const [snap, setSnap] = useState<TimerSnapshot | null>(null)
  const [ready, setReady] = useState<number | null>(null)
  const modeRef = useRef(mode)
  const finishRef = useRef(onFinish)
  const shoutsRef = useRef(shouts)
  const athleteIdRef = useRef(athlete.id)
  const timerStartedAt = mode.kind === 'timer' ? mode.startedAt : 0
  const readyStartedAt = mode.kind === 'ready' ? mode.startedAt : 0

  useEffect(() => {
    modeRef.current = mode
    finishRef.current = onFinish
    shoutsRef.current = shouts
    athleteIdRef.current = athlete.id
  })

  useEffect(() => {
    if (readyStartedAt === 0) return
    const announced = { current: 0 }
    let moved = false

    const tick = () => {
      const current = modeRef.current
      if (current.kind !== 'ready' || current.startedAt !== readyStartedAt || moved) return
      const count = readyCount(current.startedAt, Date.now())
      if (count === null) {
        moved = true
        setReady(null)
        setMode({
          kind: 'timer',
          rounds: current.rounds,
          startedAt: workoutStart(current.startedAt),
          pausedMs: 0,
          pausedAt: null,
        })
        return
      }
      setReady(count)
      if (count !== announced.current) {
        announced.current = count
        cue()
      }
    }

    tick()
    const id = window.setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [readyStartedAt])

  useEffect(() => {
    if (timerStartedAt === 0) return
    const announced = { current: -1 }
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
      if (!current.pausedAt) {
        for (const item of cuesBetween(current.rounds, announced.current, next.elapsedMs)) {
          if (item.kind === 'tick') tone(COUNTDOWN_BEEP.hz, COUNTDOWN_BEEP.ms / 1000)
          else if (item.kind === 'series') tone(SERIES_BEEP.hz, SERIES_BEEP.ms / 1000)
          else {
            const url = shoutForSeries(shoutsRef.current, athleteIdRef.current, item.series, SEGUNDITA_SRC)
            if (url) playUrl(url)
          }
        }
        announced.current = next.elapsedMs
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
    <div
      className={mode.kind === 'timer' ? 'session session-run' : 'session'}
      data-plate={athlete.plate}
      data-date={today}
    >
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
            onClick={() => {
              unlockShout()
              unlockUrls(Object.values(shouts[athlete.id] ?? {}))
              setMode({ kind: 'ready', rounds: mode.rounds, startedAt: Date.now() })
            }}
          >
            Empezar
          </button>
          <button type="button" className="step back" onClick={onCancel}>
            Volver
          </button>
        </div>
      ) : mode.kind === 'ready' ? (
        <div className="ready">
          <p className="ready-count">{ready ?? 5}</p>
          <button type="button" className="step" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      ) : snap && mode.kind === 'timer' ? (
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
