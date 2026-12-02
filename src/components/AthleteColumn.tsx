import { useEffect, useRef, useState } from 'react'
import { monthGrid, type Athlete } from '../domain/challenge.ts'
import { countedDates, roundsForEdit } from '../domain/stats.ts'
import type { DayLog } from '../domain/logs.ts'
import { formatClock, timerSnapshot, type TimerSnapshot } from '../domain/timer.ts'

interface AthleteColumnProps {
  athlete: Athlete
  today: string
  logs: DayLog[]
  onSave: (date: string, rounds: number) => void
}

type PanelMode =
  | { kind: 'idle' }
  | { kind: 'edit'; date: string; rounds: number }
  | { kind: 'plan'; rounds: number }
  | { kind: 'timer'; date: string; rounds: number; startedAt: number; pausedMs: number; pausedAt: number | null }

type WakeLock = { release: () => Promise<void> }

function cue() {
  try {
    const Ctx = window.AudioContext
    const ctx = new Ctx()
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

export function AthleteColumn({ athlete, today, logs, onSave }: AthleteColumnProps) {
  const month = today.slice(0, 7)
  const cells = monthGrid(today, countedDates(logs, athlete.id, month))
  const [mode, setMode] = useState<PanelMode>({ kind: 'idle' })
  const [snap, setSnap] = useState<TimerSnapshot | null>(null)
  const modeRef = useRef(mode)
  const saveRef = useRef(onSave)
  const timerStartedAt = mode.kind === 'timer' ? mode.startedAt : 0

  useEffect(() => {
    modeRef.current = mode
    saveRef.current = onSave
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
        saveRef.current(current.date, current.rounds)
        setMode({ kind: 'idle' })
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
      if (current.kind !== 'edit' && current.kind !== 'plan') return current
      const rounds = Math.min(99, Math.max(1, current.rounds + delta))
      return { ...current, rounds }
    })
  }

  const stepper = mode.kind === 'edit' || mode.kind === 'plan' ? mode : null

  return (
    <section className="panel" data-plate={athlete.plate}>
      <h2>{athlete.name}</h2>
      <div className="cal">
        {cells.map((cell, index) => {
          if (!cell) return <span key={`pad-${index}`} className="day day-pad" />
          const past = cell.date < today
          if (!past) {
            return (
              <span key={cell.date} className={`day day-${cell.mark}`}>
                {cell.day}
              </span>
            )
          }
          return (
            <button
              key={cell.date}
              type="button"
              className={`day day-${cell.mark}`}
              onClick={() =>
                setMode({
                  kind: 'edit',
                  date: cell.date,
                  rounds: roundsForEdit(logs, athlete.id, cell.date),
                })
              }
            >
              {cell.day}
            </button>
          )
        })}
      </div>

      {mode.kind === 'timer' && snap ? (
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
            <button type="button" className="step" onClick={() => setMode({ kind: 'idle' })}>
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {stepper ? (
        <div className="stepper">
          <button type="button" className="step" aria-label="Menos" onClick={() => shift(-1)}>
            −
          </button>
          <p className="step-value">{stepper.rounds}</p>
          <button type="button" className="step" aria-label="Más" onClick={() => shift(1)}>
            +
          </button>
          <button
            type="button"
            className="primary confirm"
            onClick={() => {
              if (stepper.kind === 'edit') {
                onSave(stepper.date, stepper.rounds)
                setMode({ kind: 'idle' })
                return
              }
              setMode({
                kind: 'timer',
                date: today,
                rounds: stepper.rounds,
                startedAt: Date.now(),
                pausedMs: 0,
                pausedAt: null,
              })
            }}
          >
            {stepper.kind === 'plan' ? 'Empezar' : 'OK'}
          </button>
        </div>
      ) : null}

      {mode.kind === 'idle' ? (
        <button
          type="button"
          className="primary log-btn"
          onClick={() => setMode({ kind: 'plan', rounds: roundsForEdit(logs, athlete.id, today) })}
        >
          {athlete.name}, ¿cuántas vas a hacer hoy?
        </button>
      ) : null}
    </section>
  )
}
