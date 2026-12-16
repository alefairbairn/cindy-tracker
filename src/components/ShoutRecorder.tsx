import { useEffect, useRef, useState } from 'react'
import { preferAmbientSession, releaseTracks } from '../audio/mix.ts'
import { playUrl } from '../audio/shout.ts'
import { ATHLETES } from '../domain/challenge.ts'
import { peopleForShout, pickRecorderFormat, type ShoutMap } from '../domain/shouts.ts'

const MAX_RECORD_MS = 15_000

type Phase = 'record' | 'preview' | 'who' | 'series'

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function ShoutRecorder({
  shouts,
  busy,
  onClose,
  onSave,
}: {
  shouts: ShoutMap
  busy: boolean
  onClose: () => void
  onSave: (input: {
    people: string[]
    series: number
    blob: Blob
    contentType: string
    ext: string
  }) => Promise<void>
}) {
  const people = ATHLETES.map((athlete) => ({ id: athlete.id, name: athlete.name }))
  const [phase, setPhase] = useState<Phase>('record')
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [preview, setPreview] = useState<string | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [format, setFormat] = useState<ReturnType<typeof pickRecorderFormat> | null>(null)
  const [todos, setTodos] = useState(true)
  const [picked, setPicked] = useState<string[]>([])
  const [series, setSeries] = useState(2)
  const [note, setNote] = useState<string | null>(null)
  const startedAt = useRef(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    return () => {
      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      releaseTracks(streamRef.current)
      streamRef.current = null
      preferAmbientSession()
    }
  }, [])

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  useEffect(() => {
    if (!recording) return
    const id = window.setInterval(() => {
      const next = Date.now() - startedAt.current
      setElapsed(next)
      if (next >= MAX_RECORD_MS) recorderRef.current?.stop()
    }, 200)
    return () => window.clearInterval(id)
  }, [recording])

  function resetPreview(next: string | null) {
    if (preview) URL.revokeObjectURL(preview)
    setPreview(next)
  }

  async function start() {
    setNote(null)
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setNote('Este navegador no deja grabar.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const chosen = pickRecorderFormat((mime) => MediaRecorder.isTypeSupported(mime))
      const recorder = chosen.mime
        ? new MediaRecorder(stream, { mimeType: chosen.mime })
        : new MediaRecorder(stream)
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onstop = () => {
        releaseTracks(stream)
        if (streamRef.current === stream) streamRef.current = null
        preferAmbientSession()
        setRecording(false)
        const recorded = new Blob(chunks, { type: chosen.contentType })
        if (recorded.size === 0) {
          setNote('No se grabó nada.')
          setPhase('record')
          return
        }
        setBlob(recorded)
        setFormat(chosen)
        resetPreview(URL.createObjectURL(recorded))
        setPhase('preview')
      }
      recorderRef.current = recorder
      startedAt.current = Date.now()
      setElapsed(0)
      setRecording(true)
      recorder.start()
    } catch {
      releaseTracks(streamRef.current)
      streamRef.current = null
      preferAmbientSession()
      setNote('No pude usar el micrófono.')
    }
  }

  function stop() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop()
  }

  function rerecord() {
    setBlob(null)
    setFormat(null)
    resetPreview(null)
    setPhase('record')
  }

  function togglePerson(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  const chosen = peopleForShout(todos, picked, people.map((person) => person.id))

  async function confirm() {
    if (!blob || !format || chosen.length === 0) return
    await onSave({
      people: chosen,
      series,
      blob,
      contentType: format.contentType,
      ext: format.ext,
    })
  }

  return (
    <section className="shout-sheet" aria-label="Grabar grito">
      <div className="shout-head">
        <h2>Grabar grito</h2>
        <button type="button" className="mini" onClick={onClose} aria-label="Cerrar">
          ×
        </button>
      </div>

      {phase === 'record' ? (
        recording ? (
          <>
            <p className="step-value shout-clock">{clock(elapsed)}</p>
            <button type="button" className="primary confirm" onClick={stop}>
              Parar
            </button>
          </>
        ) : (
          <button type="button" className="primary confirm" onClick={() => void start()}>
            Grabar
          </button>
        )
      ) : null}

      {phase === 'preview' && preview ? (
        <>
          <button type="button" className="primary confirm" onClick={() => playUrl(preview)}>
            Escuchar
          </button>
          <button type="button" className="step clear" onClick={rerecord}>
            Volver a grabar
          </button>
          <button type="button" className="primary confirm" onClick={() => setPhase('who')}>
            Siguiente
          </button>
        </>
      ) : null}

      {phase === 'who' ? (
        <>
          <p className="shout-label">¿De quién es?</p>
          <label className="shout-check">
            <input
              type="checkbox"
              checked={todos}
              onChange={(event) => {
                setTodos(event.target.checked)
                if (!event.target.checked) setPicked([])
              }}
            />
            Todos
          </label>
          {people.map((person) => (
            <label key={person.id} className="shout-check">
              <input
                type="checkbox"
                checked={todos || picked.includes(person.id)}
                disabled={todos}
                onChange={() => togglePerson(person.id)}
              />
              {person.name}
            </label>
          ))}
          <button type="button" className="primary confirm" disabled={chosen.length === 0} onClick={() => setPhase('series')}>
            Siguiente
          </button>
        </>
      ) : null}

      {phase === 'series' ? (
        <>
          <p className="shout-label">Serie</p>
          <div className="stepper">
            <button type="button" className="step" aria-label="Menos" onClick={() => setSeries((value) => Math.max(1, value - 1))}>
              −
            </button>
            <p className="step-value">{series}</p>
            <button type="button" className="step" aria-label="Más" onClick={() => setSeries((value) => Math.min(99, value + 1))}>
              +
            </button>
            <button type="button" className="primary confirm" disabled={busy} onClick={() => void confirm()}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </>
      ) : null}

      {note ? <p className="sync-warning">{note}</p> : null}

      <SavedShouts shouts={shouts} people={people} />
    </section>
  )
}

function SavedShouts({
  shouts,
  people,
}: {
  shouts: ShoutMap
  people: { id: string; name: string }[]
}) {
  const rows = people.flatMap((person) =>
    Object.entries(shouts[person.id] ?? {})
      .sort((left, right) => Number(left[0]) - Number(right[0]))
      .map(([series, url]) => ({ person, series, url })),
  )
  if (rows.length === 0) return null
  return (
    <div className="shout-saved">
      <p className="shout-label">Guardados</p>
      {rows.map((row) => (
        <button key={`${row.person.id}-${row.series}`} type="button" className="step clear" onClick={() => playUrl(row.url)}>
          {row.person.name} · serie {row.series}
        </button>
      ))}
    </div>
  )
}
