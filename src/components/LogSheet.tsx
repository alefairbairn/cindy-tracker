import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { athleteById, formatDay, type AthleteId } from '../domain/challenge.ts'
import type { DayLog } from '../domain/logs.ts'

export interface LogDraft {
  athleteId: AthleteId
  date: string
  rounds: string
  originalDate: string | null
}

interface LogSheetProps {
  draft: LogDraft
  logs: DayLog[]
  onChange: (draft: LogDraft) => void
  onClose: () => void
  onSave: (draft: LogDraft) => Promise<string | null>
}

export function LogSheet({ draft, logs, onChange, onClose, onSave }: LogSheetProps) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const athlete = athleteById(draft.athleteId)
  const sameDay = logs.some((log) => log.athleteId === draft.athleteId && log.date === draft.date)
  const moving = draft.originalDate !== null && draft.originalDate !== draft.date

  useEffect(() => {
    document.body.classList.add('sheet-open')
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.classList.remove('sheet-open')
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!draft.date) {
      setError('Elegí el día.')
      return
    }
    setBusy(true)
    const message = await onSave(draft)
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="kicker">{draft.originalDate ? 'corregir' : 'anotar'}</p>
        <h2 id="sheet-title">
          {draft.originalDate ? `Corregí la de ${athlete.name}` : `Anotá la de ${athlete.name}`}
        </h2>
        <form onSubmit={(event) => void submit(event)}>
          <label htmlFor="log-date">Día</label>
          <input
            id="log-date"
            type="date"
            min="2026-12-01"
            max="2026-12-31"
            value={draft.date}
            required
            onChange={(event) => {
              setError(null)
              onChange({ ...draft, date: event.target.value })
            }}
          />
          <label htmlFor="log-rounds">Rondas completas</label>
          <input
            id="log-rounds"
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]*"
            maxLength={2}
            placeholder="18"
            value={draft.rounds}
            autoFocus
            onFocus={(event) => event.currentTarget.scrollIntoView({ block: 'center' })}
            onChange={(event) => {
              setError(null)
              onChange({ ...draft, rounds: event.target.value })
            }}
          />
          <p className="fine">
            Rondas enteras en los 20 minutos. Con una ya cuenta como Cindy del día. Si fueron dos
            entrenos, dejá las rondas que quieras: igual suma una sola a la meta.
          </p>
          {sameDay && !moving ? (
            <p className="fine">Ese día ya estaba. Si guardás, actualizo las rondas y no suma otra.</p>
          ) : null}
          {moving && draft.originalDate ? (
            <p className="fine">Movés el {formatDay(draft.originalDate)} a esta fecha.</p>
          ) : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="sheet-actions">
            <button type="submit" className="primary" disabled={busy}>
              {busy ? 'Guardando…' : sameDay && !moving ? 'Actualizá las rondas' : 'Guardá la Cindy'}
            </button>
            <button type="button" className="ghost" onClick={onClose} disabled={busy}>
              Cancelá
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
