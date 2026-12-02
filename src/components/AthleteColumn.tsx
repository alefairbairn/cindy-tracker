import { useState } from 'react'
import { monthGrid, type Athlete } from '../domain/challenge.ts'
import { countedDates, roundsForEdit } from '../domain/stats.ts'
import type { DayLog } from '../domain/logs.ts'

interface AthleteColumnProps {
  athlete: Athlete
  today: string
  logs: DayLog[]
  onSave: (date: string, rounds: number) => void
  onPlan: () => void
}

export function AthleteColumn({ athlete, today, logs, onSave, onPlan }: AthleteColumnProps) {
  const month = today.slice(0, 7)
  const cells = monthGrid(today, countedDates(logs, athlete.id, month))
  const [edit, setEdit] = useState<{ date: string; rounds: number } | null>(null)

  function shift(delta: number) {
    setEdit((current) =>
      current ? { ...current, rounds: Math.min(99, Math.max(1, current.rounds + delta)) } : current,
    )
  }

  return (
    <section className="panel" data-plate={athlete.plate}>
      <h2>{athlete.name}</h2>
      <div className="cal">
        {cells.map((cell, index) => {
          if (!cell) return <span key={`pad-${index}`} className="day day-pad" />
          if (cell.date >= today) {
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
                setEdit({ date: cell.date, rounds: roundsForEdit(logs, athlete.id, cell.date) })
              }
            >
              {cell.day}
            </button>
          )
        })}
      </div>

      {edit ? (
        <div className="stepper">
          <button type="button" className="step" aria-label="Menos" onClick={() => shift(-1)}>
            −
          </button>
          <p className="step-value">{edit.rounds}</p>
          <button type="button" className="step" aria-label="Más" onClick={() => shift(1)}>
            +
          </button>
          <button
            type="button"
            className="primary confirm"
            onClick={() => {
              onSave(edit.date, edit.rounds)
              setEdit(null)
            }}
          >
            OK
          </button>
        </div>
      ) : (
        <button type="button" className="primary log-btn" onClick={onPlan}>
          {athlete.name}, ¿cuántas vas a hacer hoy?
        </button>
      )}
    </section>
  )
}
