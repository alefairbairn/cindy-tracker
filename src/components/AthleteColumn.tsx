import { useState } from 'react'
import { monthGrid, type Athlete } from '../domain/challenge.ts'
import { countedDates, lastLoggedRounds } from '../domain/stats.ts'
import type { DayLog } from '../domain/logs.ts'

interface AthleteColumnProps {
  athlete: Athlete
  today: string
  logs: DayLog[]
  onSave: (rounds: number) => void
}

export function AthleteColumn({ athlete, today, logs, onSave }: AthleteColumnProps) {
  const month = today.slice(0, 7)
  const cells = monthGrid(today, countedDates(logs, athlete.id, month))
  const [open, setOpen] = useState(false)
  const [rounds, setRounds] = useState(12)

  function openLogger() {
    setRounds(lastLoggedRounds(logs, athlete.id))
    setOpen(true)
  }

  return (
    <section className="panel" data-plate={athlete.plate} aria-labelledby={`${athlete.id}-name`}>
      <h2 id={`${athlete.id}-name`}>{athlete.name}</h2>
      <div className="cal" role="grid" aria-label={athlete.name}>
        {cells.map((cell, index) =>
          cell ? (
            <span key={cell.date} className={`day day-${cell.mark}`} role="gridcell">
              {cell.day}
            </span>
          ) : (
            <span key={`pad-${index}`} className="day day-pad" />
          ),
        )}
      </div>
      {open ? (
        <div className="stepper">
          <button
            type="button"
            className="step"
            aria-label="Menos"
            onClick={() => setRounds((value) => Math.max(1, value - 1))}
          >
            −
          </button>
          <p className="step-value">{rounds}</p>
          <button
            type="button"
            className="step"
            aria-label="Más"
            onClick={() => setRounds((value) => Math.min(99, value + 1))}
          >
            +
          </button>
          <button
            type="button"
            className="primary confirm"
            onClick={() => {
              onSave(rounds)
              setOpen(false)
            }}
          >
            OK
          </button>
        </div>
      ) : (
        <button type="button" className="primary log-btn" onClick={openLogger}>
          {athlete.name}
        </button>
      )}
    </section>
  )
}
