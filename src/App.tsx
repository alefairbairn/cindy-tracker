import { useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import { ATHLETES, defaultLogDate, todayISO, type AthleteId, type PlateTone } from './domain/challenge.ts'
import {
  accessCode,
  clearGateFlag,
  codeMatches,
  isGateOpen,
  readGateFlag,
  writeGateFlag,
} from './domain/gate.ts'
import { parseLogList, parseRoundsInput, saveDay, serializeBoard, type DayLog, type SaveDayError } from './domain/logs.ts'
import { athleteStats, chalkComment } from './domain/stats.ts'
import { loadBoard, saveBoard } from './data/board.ts'
import { createBrowserIO, LOG_STORAGE_KEY } from './data/storage.ts'
import { AccessGate } from './components/AccessGate.tsx'
import { AthleteColumn } from './components/AthleteColumn.tsx'
import { LogSheet, type LogDraft } from './components/LogSheet.tsx'
import { PlateMark } from './components/PlateMark.tsx'
import { PlateShatter } from './components/PlateShatter.tsx'

const SAVE_ERROR: Record<SaveDayError, string> = {
  'date-out-of-range': 'Solo cuenta del 1 al 31 de diciembre de 2026.',
  'rounds-invalid': 'Las rondas van en un número entero, de 1 a 99.',
  'date-taken': 'Ese día ya tiene una Cindy. Editá esa, o elegí otro día.',
}

function plateOf(id: AthleteId): PlateTone {
  return id === 'alejandro' ? 'blue' : 'red'
}

async function shareOrDownload(logs: DayLog[]): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const json = serializeBoard(logs)
  const file = new File([json], 'cindy-diciembre-2026.json', { type: 'application/json' })
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Pizarra Cindy' })
        return 'shared'
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      }
    }
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'cindy-diciembre-2026.json'
  link.click()
  URL.revokeObjectURL(url)
  return 'downloaded'
}

export default function App() {
  const expected = accessCode()
  const [unlocked, setUnlocked] = useState(() => isGateOpen(readGateFlag(), expected))

  if (!unlocked) {
    return (
      <AccessGate
        configured={expected.length > 0}
        onUnlock={(typed) => {
          if (!codeMatches(typed, expected)) return false
          try {
            writeGateFlag(expected)
          } catch {
            // Igual abrimos esta visita. Si el navegador bloquea storage, no queda recordado.
          }
          setUnlocked(true)
          return true
        }}
      />
    )
  }

  return (
    <Board
      onLock={() => {
        try {
          clearGateFlag()
        } catch {
          // Cerramos la vista igual.
        }
        setUnlocked(false)
      }}
    />
  )
}

function Board({ onLock }: { onLock: () => void }) {
  const [{ io, configWarning }] = useState(() => createBrowserIO())
  const [logs, setLogs] = useState<DayLog[] | null>(null)
  const [mode, setMode] = useState<'local' | 'shared'>('local')
  const [warning, setWarning] = useState<string | null>(configWarning)
  const [status, setStatus] = useState<string | null>(null)
  const [draft, setDraft] = useState<LogDraft | null>(null)
  const [fx, setFx] = useState<{ id: number; tone: PlateTone }>({ id: 0, tone: 'red' })
  const [today, setToday] = useState(() => todayISO())

  useEffect(() => {
    let active = true
    void loadBoard(io).then((snapshot) => {
      if (!active) return
      setLogs(snapshot.logs)
      setMode(snapshot.mode)
      setWarning(snapshot.warning ?? configWarning)
    })
    return () => {
      active = false
    }
  }, [io, configWarning])

  useEffect(() => {
    function syncToday() {
      setToday(todayISO())
    }
    function onStorage(event: StorageEvent) {
      if (event.key !== LOG_STORAGE_KEY || !event.newValue) return
      try {
        setLogs(parseLogList(JSON.parse(event.newValue) as unknown))
      } catch {
        // Otra pestaña escribió algo que no es la pizarra.
      }
    }
    window.addEventListener('focus', syncToday)
    document.addEventListener('visibilitychange', syncToday)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('focus', syncToday)
      document.removeEventListener('visibilitychange', syncToday)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  useEffect(() => {
    if (!status) return
    const timeout = window.setTimeout(() => setStatus(null), 2400)
    return () => window.clearTimeout(timeout)
  }, [status])

  async function persist(next: DayLog[], celebrate: AthleteId | null): Promise<string | null> {
    const saved = await saveBoard(io, next)
    if (!saved.ok) {
      setWarning(saved.warning)
      return saved.warning
    }
    setLogs(next)
    setWarning(saved.warning ?? configWarning)
    if (celebrate) {
      setDraft(null)
      setFx((current) => ({ id: current.id + 1, tone: plateOf(celebrate) }))
      setStatus(saved.warning ? 'Anotado en este teléfono.' : 'Quedó en la pizarra.')
    }
    return null
  }

  async function onSave(current: LogDraft): Promise<string | null> {
    if (!logs) return 'Todavía estoy cargando la pizarra.'
    const rounds = parseRoundsInput(current.rounds)
    if (rounds === null) return SAVE_ERROR['rounds-invalid']
    const result = saveDay(logs, {
      athleteId: current.athleteId,
      date: current.date,
      rounds,
      originalDate: current.originalDate,
    })
    if (!result.ok) return SAVE_ERROR[result.error]
    return persist(result.logs, current.athleteId)
  }

  async function onDelete(athleteId: AthleteId, date: string) {
    if (!logs) return
    const next = logs.filter((log) => !(log.athleteId === athleteId && log.date === date))
    const message = await persist(next, null)
    if (message) return
    setStatus('Día borrado.')
    setDraft((current) => {
      if (!current || current.athleteId !== athleteId) return current
      if (current.date === date || current.originalDate === date) return null
      return current
    })
  }

  function openCreate(athleteId: AthleteId) {
    const date = defaultLogDate()
    const existing = logs?.find((log) => log.athleteId === athleteId && log.date === date)
    setDraft({
      athleteId,
      date,
      rounds: existing ? String(existing.rounds) : '',
      originalDate: null,
    })
  }

  function openEdit(athleteId: AthleteId, date: string) {
    const existing = logs?.find((log) => log.athleteId === athleteId && log.date === date)
    setDraft({
      athleteId,
      date,
      rounds: existing ? String(existing.rounds) : '',
      originalDate: date,
    })
  }

  async function onImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !logs) return
    let parsed: unknown
    try {
      parsed = JSON.parse(await file.text()) as unknown
    } catch {
      setWarning('Ese archivo no es JSON.')
      return
    }
    const incoming = parseLogList(parsed)
    if (incoming.length === 0) {
      setWarning('No encontré Cindys válidas de diciembre 2026 en ese archivo.')
      return
    }
    const message = await persist(mergeImported(logs, incoming), null)
    if (!message) setStatus('Mezclé la pizarra.')
  }

  return (
    <>
      <main className="wrap">
        <div className="board-frame">
          <header className="top">
            <div className="brand">
              <PlateMark tone="red" size={54} />
              <div>
                <p className="kicker">la pizarra</p>
                <h1>Cindy</h1>
              </div>
              <PlateMark tone="blue" size={54} />
            </div>
            <p className="month">Diciembre 2026</p>
            <p className="lede">
              Eloy va por 25. Alejandro Fairbairn, por 20. Si no está anotado, no pasó.
            </p>
            <p className="what">
              Una Cindy son 20 minutos contra el reloj. En cada ronda: 5 dominadas, 10 flexiones y
              15 sentadillas al aire. Hacés las rondas que te den y las anotás. Cada día que la
              cargás suma una Cindy.
            </p>
            {logs ? <p className="comment">{chalkComment(logs)}</p> : null}
          </header>

          <p className={warning ? 'banner' : 'banner quiet'} role="status">
            {warning ??
              (mode === 'local'
                ? 'Guardado en este teléfono (localStorage). El otro celular no se entera hasta que exporten el JSON o configuren un almacén compartido.'
                : 'Almacén compartido activo. Los dos teléfonos leen y escriben el mismo JSON.')}
          </p>

          {logs === null ? (
            <p className="loading">Cargando la pizarra…</p>
          ) : (
            <div className="panels">
              {ATHLETES.map((athlete) => (
                <AthleteColumn
                  key={athlete.id}
                  athlete={athlete}
                  stats={athleteStats(logs, athlete.id, today)}
                  onAdd={() => openCreate(athlete.id)}
                  onEdit={(date) => openEdit(athlete.id, date)}
                  onDelete={(date) => void onDelete(athlete.id, date)}
                />
              ))}
            </div>
          )}

          <section className="rules">
            <h2>Cómo se cuenta</h2>
            <p>
              La racha actual son días seguidos de diciembre 2026 con al menos una Cindy. Si hoy ya
              cargaste, cuenta hasta hoy. Si hoy todavía no, sigue viva solo cuando ayer sí. Un día
              en blanco la corta. Noviembre no entra, y el 1 no se engancha con nada.
            </p>
            <p>
              La racha más larga es el tramo seguido más grande del mes, aunque ya se haya cortado.
              Si diciembre ya terminó, la racha actual es la que seguía el 31. Si el 31 está vacío,
              queda en 0.
            </p>
            <p>
              El porcentaje es las Cindys sobre la meta, redondeado. Un día es una Cindy: no se
              cargan dos el mismo día.
            </p>
          </section>

          <section className="tools">
            <h2>Pasar la pizarra</h2>
            <p>
              Sin almacén compartido, este JSON es la forma de llevar los datos al otro teléfono.
              Importar mezcla: si los dos anotaron el mismo día, gana el que se actualizó último. No
              borra días que el archivo no trae.
            </p>
            <div className="tools-row">
              <button
                type="button"
                className="ghost"
                disabled={!logs}
                onClick={() => {
                  if (!logs) return
                  void shareOrDownload(logs).then((result) => {
                    if (result === 'downloaded') setStatus('Bajó el JSON.')
                    if (result === 'shared') setStatus('Listo para mandar.')
                  })
                }}
              >
                Exportá
              </button>
              <label className={logs ? 'ghost file-btn' : 'ghost file-btn is-disabled'}>
                Importá
                <input
                  type="file"
                  accept="application/json,.json"
                  disabled={!logs}
                  onChange={(event) => void onImport(event)}
                />
              </label>
            </div>
          </section>

          <button type="button" className="text-btn" onClick={onLock}>
            Cerrar pizarra
          </button>
        </div>
      </main>

      {draft && logs ? (
        <LogSheet
          draft={draft}
          logs={logs}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onSave={onSave}
        />
      ) : null}
      <PlateShatter fx={fx} />
      {status ? (
        <p className="toast" role="status">
          {status}
        </p>
      ) : null}
    </>
  )
}

function mergeImported(current: DayLog[], incoming: DayLog[]): DayLog[] {
  return parseLogList({ logs: [...current, ...incoming] })
}
