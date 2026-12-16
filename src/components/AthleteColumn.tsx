import { useState } from 'react'
import { playVacuna } from '../audio/shout.ts'
import { canEditDay, dateForManualSave, monthGrid, type Athlete, type CalendarCell } from '../domain/challenge.ts'
import { countedDates, monthHighlights, monthStats, percentToward, roundsForEdit } from '../domain/stats.ts'
import type { DayLog } from '../domain/logs.ts'
import type { DayHighlight } from '../domain/stats.ts'
import { activeVaccinations, type Vaccination } from '../domain/vaccinations.ts'

function dayClass(cell: CalendarCell, vaccinated: boolean): string {
  const today = cell.today && cell.mark !== 'today' ? ' day-today' : ''
  const vax = vaccinated ? ' day-vax' : ''
  return `day day-${cell.mark}${today}${vax}`
}

function formatFact(item: DayHighlight): string {
  const [, month, day] = item.date.split('-')
  return `${Number(day)}/${Number(month)} · ${item.rounds}`
}

interface AthleteColumnProps {
  athlete: Athlete
  today: string
  month: string
  logs: DayLog[]
  onSave: (date: string, rounds: number) => void
  onClear: (date: string) => void
  onPlan: () => void
  goal: number
  onGoal: (goal: number) => void
  shots?: Vaccination[]
  onSaveVaccination?: (date: string) => void
  onClearVaccination?: () => void
}

export function AthleteColumn({
  athlete,
  today,
  month,
  logs,
  onSave,
  onClear,
  onPlan,
  goal,
  onGoal,
  shots,
  onSaveVaccination,
  onClearVaccination,
}: AthleteColumnProps) {
  const counted = countedDates(logs, athlete.id, month)
  const stats = monthStats(logs, athlete.id, month)
  const cells = monthGrid(today, counted, month)
  const highlights = monthHighlights(logs, athlete.id, month)
  const [edit, setEdit] = useState<{ date: string; rounds: number; live: boolean } | null>(null)
  const [vaxPicking, setVaxPicking] = useState(false)
  const vaxDates = new Set(activeVaccinations(shots).map((shot) => shot.date))

  function pickVaccination(date: string) {
    if (!onSaveVaccination || !onClearVaccination) return
    if (vaxDates.has(date)) onClearVaccination()
    else onSaveVaccination(date)
    setVaxPicking(false)
  }

  function shift(delta: number) {
    setEdit((current) =>
      current ? { ...current, rounds: Math.min(99, Math.max(1, current.rounds + delta)) } : current,
    )
  }

  return (
    <section className="panel" data-plate={athlete.plate}>
      <div className="who">
        <h2>
          {athlete.name} {counted.size} / {goal}
        </h2>
        <button type="button" className="mini" aria-label="Bajar meta" onClick={() => onGoal(Math.max(1, goal - 1))}>
          −
        </button>
        <button type="button" className="mini" aria-label="Subir meta" onClick={() => onGoal(Math.min(99, goal + 1))}>
          +
        </button>
      </div>
      {'tagline' in athlete && athlete.tagline ? <p className="fact tagline">{athlete.tagline}</p> : null}
      <div className="cal">
        {cells.map((cell, index) => {
          if (!cell) return <span key={`pad-${index}`} className="day day-pad" />
          const vaccinated = vaxDates.has(cell.date)
          if (!vaxPicking && !vaccinated && !canEditDay(cell.date, today)) {
            return (
              <span key={cell.date} className={dayClass(cell, vaccinated)}>
                {cell.day}
              </span>
            )
          }
          return (
            <button
              key={cell.date}
              type="button"
              className={dayClass(cell, vaccinated)}
              onClick={() => {
                if (vaxPicking || vaccinated) {
                  pickVaccination(cell.date)
                  return
                }
                setEdit({
                  date: cell.date,
                  rounds: roundsForEdit(logs, athlete.id, cell.date),
                  live: cell.today,
                })
              }}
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
              onSave(dateForManualSave(edit.live, edit.date), edit.rounds)
              setEdit(null)
            }}
          >
            OK
          </button>
          <button
            type="button"
            className="step clear"
            onClick={() => {
              onClear(dateForManualSave(edit.live, edit.date))
              setEdit(null)
            }}
          >
            No hice ese día
          </button>
        </div>
      ) : (
        <button type="button" className="primary log-btn" onClick={onPlan}>
          {athlete.name}, ¿cuántas vas a hacer hoy?
        </button>
      )}
      {onSaveVaccination ? (
        <button
          type="button"
          className="vax-btn"
          aria-pressed={vaxPicking}
          onClick={() => {
            playVacuna()
            setVaxPicking((open) => !open)
          }}
        >
          {athlete.name}, ¿qué día la vas a vacunar? 💉
        </button>
      ) : null}
      {vaxPicking ? <p className="vax-hint">Tocá el día en el calendario.</p> : null}
      <p className="fact">
        {stats.rounds} rondas · {percentToward(stats.days, goal)}%
      </p>
      <p className="fact">Récord {highlights.record ? formatFact(highlights.record) : '—'}</p>
      <p className="fact">Último {highlights.last ? formatFact(highlights.last) : '—'}</p>
    </section>
  )
}
