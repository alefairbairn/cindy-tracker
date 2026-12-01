import { useState } from 'react'
import { formatDay, roundLabel, type Athlete } from '../domain/challenge.ts'
import type { AthleteStats } from '../domain/stats.ts'
import { PlateMark } from './PlateMark.tsx'

interface AthleteColumnProps {
  athlete: Athlete
  stats: AthleteStats
  onAdd: () => void
  onEdit: (date: string) => void
  onDelete: (date: string) => void
}

export function AthleteColumn({ athlete, stats, onAdd, onEdit, onDelete }: AthleteColumnProps) {
  const [armed, setArmed] = useState<string | null>(null)
  const done = stats.count >= stats.goal
  const width = `${Math.min(100, stats.percent)}%`

  return (
    <section className={done ? 'panel is-done' : 'panel'} aria-labelledby={`${athlete.id}-name`}>
      <header className="panel-head">
        <h2 id={`${athlete.id}-name`}>
          <PlateMark tone={athlete.plate} size={26} />
          <span>{athlete.name}</span>
        </h2>
        <p>
          meta {stats.goal}
          {done ? <span className="stamp">LISTO</span> : null}
        </p>
      </header>

      <div className="score">
        <div>
          <p className="count">{stats.count}</p>
          <p className="count-label">Cindys</p>
        </div>
        <div className="score-side">
          <p className="pct">{stats.percent}%</p>
          <p className="fraction">
            {stats.count}/{stats.goal}
          </p>
        </div>
      </div>

      <div
        className="bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={stats.goal}
        aria-valuenow={Math.min(stats.count, stats.goal)}
        aria-label={`Avance de ${athlete.name}`}
      >
        <span style={{ width }} />
      </div>

      <div className="streaks">
        <div>
          <strong>{stats.currentStreak}</strong>
          <span>racha</span>
        </div>
        <div>
          <strong>{stats.longestStreak}</strong>
          <span>mejor racha</span>
        </div>
        <div>
          <strong>{stats.totalRounds}</strong>
          <span>rondas</span>
        </div>
        <div>
          <strong>{stats.bestRounds}</strong>
          <span>mejor día</span>
        </div>
      </div>

      <button type="button" className="primary" onClick={onAdd}>
        Anotá rondas
      </button>

      {stats.history.length === 0 ? (
        <p className="empty">Todavía nada. Cuando la hagas, anotala.</p>
      ) : (
        <ul className="history">
          {stats.history.map((log) => (
            <li key={log.date}>
              <div className="history-top">
                <span>{formatDay(log.date)}</span>
                <strong>{roundLabel(log.rounds)}</strong>
              </div>
              {armed === log.date ? (
                <div className="history-actions">
                  <span className="fine">¿Seguro que la borrás?</span>
                  <button type="button" className="ghost danger" onClick={() => onDelete(log.date)}>
                    Sí, borrala
                  </button>
                  <button type="button" className="ghost" onClick={() => setArmed(null)}>
                    No, dejala
                  </button>
                </div>
              ) : (
                <div className="history-actions">
                  <button type="button" className="ghost" onClick={() => onEdit(log.date)}>
                    Editá
                  </button>
                  <button type="button" className="ghost" onClick={() => setArmed(log.date)}>
                    Borrá
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
