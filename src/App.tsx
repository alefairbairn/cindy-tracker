import { useCallback, useEffect, useRef, useState } from 'react'
import { APP_SUBTITLE, APP_TITLE, ATHLETES, advanceToday, athleteById, formatMonth, monthOf, shiftMonth, TODAY_ROLL_MS, todayISO, type AthleteId, type PlateTone } from './domain/challenge.ts'
import { clearDay, DEFAULT_GOALS, parseBoardDocument, saveDay, type DayLog, type Goals } from './domain/logs.ts'
import { activeVaccinations, clearVaccinations, setVaccination, type Vaccinations } from './domain/vaccinations.ts'
import { emptyPending, logKey, withoutApplied, type DayChange, type PendingChanges, type ShoutChange } from './domain/sync.ts'
import type { ShoutMap, ShoutTimes } from './domain/shouts.ts'
import { shouldReloadForBundle } from './data/bundle.ts'
import { roundsForEdit } from './domain/stats.ts'
import { commitSnapshot, loadBoard, saveBoard, saveCelebration, shouldApplyRemoteSnapshot, type BoardSnapshot } from './data/board.ts'
import { createBrowserIO, LOG_STORAGE_KEY } from './data/storage.ts'
import { AthleteColumn } from './components/AthleteColumn.tsx'
import { PlateShatter } from './components/PlateShatter.tsx'
import { SessionScreen } from './components/SessionScreen.tsx'
import { ShoutRecorder } from './components/ShoutRecorder.tsx'

function plateOf(id: AthleteId): PlateTone {
  return athleteById(id).plate
}

export default function App() {
  return <Board />
}

function Board() {
  const [browser] = useState(() => createBrowserIO())
  const { io, uploadShout } = browser
  const [logs, setLogs] = useState<DayLog[] | null>(null)
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS)
  const [vaccinations, setVaccinations] = useState<Vaccinations>({})
  const [shouts, setShouts] = useState<ShoutMap>({})
  const [, setShoutTimes] = useState<ShoutTimes>({})
  const [recording, setRecording] = useState(false)
  const [savingShout, setSavingShout] = useState(false)
  const [mode, setMode] = useState<'local' | 'shared'>('local')
  const [fx, setFx] = useState<{ id: number; tone: PlateTone }>({ id: 0, tone: 'red' })
  const [today, setToday] = useState(() => todayISO())
  const [month, setMonth] = useState(() => monthOf(todayISO()))
  const [warning, setWarning] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<AthleteId | null>(null)
  const saving = useRef(false)
  const syncEpoch = useRef(0)
  const seenRevision = useRef(0)

  const applyLoaded = useCallback(
    (ticket: number, snapshot: BoardSnapshot) => {
      if (
        !shouldApplyRemoteSnapshot({
          ticket,
          epoch: syncEpoch.current,
          saving: saving.current,
          seenRevision: seenRevision.current,
          nextRevision: snapshot.revision,
        })
      ) {
        return
      }
      seenRevision.current = snapshot.revision
      commitSnapshot(io, snapshot)
      setLogs(snapshot.logs)
      setGoals(snapshot.goals)
      setVaccinations(snapshot.vaccinations)
      setShouts(snapshot.shouts)
      setShoutTimes(snapshot.shoutTimes)
      setMode(snapshot.mode)
      setWarning(snapshot.warning)
    },
    [io],
  )

  const watchBundle = useCallback(async () => {
    if (saving.current) return
    try {
      const response = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' })
      if (!response.ok) return
      const html = await response.text()
      const current = document.querySelector('script[type="module"]')?.getAttribute('src')
      if (shouldReloadForBundle(current, html)) window.location.reload()
    } catch {
      // Si el HTML nuevo no llega, seguimos con este paquete.
    }
  }, [])

  const refreshFromStore = useCallback(async () => {
    if (saving.current) return
    await watchBundle()
    if (saving.current) return
    const ticket = ++syncEpoch.current
    const snapshot = await loadBoard(io)
    applyLoaded(ticket, snapshot)
  }, [applyLoaded, io, watchBundle])

  useEffect(() => {
    let active = true
    const ticket = ++syncEpoch.current
    void loadBoard(io).then((snapshot) => {
      if (!active) return
      applyLoaded(ticket, snapshot)
    })
    return () => {
      active = false
    }
  }, [applyLoaded, io])

  useEffect(() => {
    function syncToday() {
      setToday((shown) => advanceToday(shown))
    }
    function onStorage(event: StorageEvent) {
      if (event.key !== LOG_STORAGE_KEY || !event.newValue) return
      try {
        const document = parseBoardDocument(JSON.parse(event.newValue) as unknown)
        setLogs(document.logs)
        setGoals(document.goals)
        setVaccinations(document.vaccinations)
        setShouts(document.shouts)
        setShoutTimes(document.shoutTimes)
      } catch {
        // Otra pestaña escribió algo que no es la pizarra.
      }
    }
    function onFocus() {
      syncToday()
      if (document.visibilityState === 'visible') void refreshFromStore()
      else void watchBundle()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('storage', onStorage)
    }
  }, [refreshFromStore, watchBundle])

  useEffect(() => {
    const timer = window.setInterval(() => setToday((shown) => advanceToday(shown)), TODAY_ROLL_MS)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    document.title = APP_TITLE
  }, [])

  const viewedMonth = month > monthOf(today) ? monthOf(today) : month

  useEffect(() => {
    if (mode !== 'shared') return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      void refreshFromStore()
    }, 20000)
    return () => window.clearInterval(timer)
  }, [mode, refreshFromStore])

  function readPending(): PendingChanges {
    return io.readPending?.() ?? emptyPending()
  }

  function noteShout(entry: ShoutChange) {
    const current = readPending()
    io.writePending?.({
      ...current,
      shouts: [
        ...current.shouts.filter((shout) => !(shout.person === entry.person && shout.series === entry.series)),
        entry,
      ],
    })
  }

  function noteLog(entry: DayChange) {
    const current = readPending()
    const key = logKey(entry.athleteId, entry.date)
    io.writePending?.({
      ...current,
      logs: [...current.logs.filter((log) => logKey(log.athleteId, log.date) !== key), entry],
    })
  }

  async function persist(nextLogs: DayLog[], celebrate: AthleteId | null) {
    const ticket = ++syncEpoch.current
    const sending = readPending()
    saving.current = true
    try {
      const saved = await saveBoard(io, sending)
      if (ticket !== syncEpoch.current) return
      if (!saved.ok) {
        setLogs(nextLogs)
        setWarning(saved.warning)
        return
      }
      io.writePending?.(withoutApplied(readPending(), sending))
      if (saved.revision > seenRevision.current) seenRevision.current = saved.revision
      setLogs(saved.logs)
      setGoals(saved.goals)
      setVaccinations(saved.vaccinations)
      setShouts(saved.shouts)
      setShoutTimes(saved.shoutTimes)
      if (!saveCelebration(saved)) {
        setWarning(saved.warning)
        return
      }
      setWarning(null)
      if (celebrate) setFx((current) => ({ id: current.id + 1, tone: plateOf(celebrate) }))
    } finally {
      saving.current = false
    }
  }

  async function onGoal(athleteId: AthleteId, next: number) {
    if (!logs) return
    const updatedAt = new Date().toISOString()
    const current = readPending()
    io.writePending?.({
      ...current,
      goals: [...current.goals.filter((goal) => goal.athleteId !== athleteId), { athleteId, value: next, updatedAt }],
    })
    io.writeGoals?.({ ...goals, [athleteId]: next }, updatedAt)
    await persist(logs, null)
  }

  async function onClear(athleteId: AthleteId, date: string) {
    if (!logs) return
    const updatedAt = new Date().toISOString()
    noteLog({ athleteId, date, rounds: 0, updatedAt, deleted: true })
    await persist(clearDay(logs, athleteId, date, updatedAt), null)
  }

  async function onSave(athleteId: AthleteId, date: string, rounds: number) {
    if (!logs) return
    const updatedAt = new Date().toISOString()
    noteLog({ athleteId, date, rounds, updatedAt })
    const result = saveDay(logs, { athleteId, date, rounds, now: updatedAt })
    if (!result.ok) return
    await persist(result.logs, athleteId)
  }

  async function onSaveVaccination(person: string, date: string) {
    if (!logs) return
    const updatedAt = new Date().toISOString()
    const previous = vaccinations[person] ?? []
    const current = readPending()
    io.writePending?.({
      ...current,
      vaccinations: [
        ...current.vaccinations,
        ...activeVaccinations(previous)
          .filter((shot) => shot.date !== date)
          .map((shot) => ({ person, date: shot.date, updatedAt, deleted: true as const })),
        { person, date, updatedAt },
      ],
    })
    const next = setVaccination(vaccinations, person, date, updatedAt)
    io.writeVaccinations?.(next)
    setVaccinations(next)
    await persist(logs, null)
  }

  async function onClearVaccination(person: string) {
    if (!logs) return
    const updatedAt = new Date().toISOString()
    const previous = vaccinations[person] ?? []
    const current = readPending()
    io.writePending?.({
      ...current,
      vaccinations: [
        ...current.vaccinations,
        ...activeVaccinations(previous).map((shot) => ({ person, date: shot.date, updatedAt, deleted: true as const })),
      ],
    })
    const next = clearVaccinations(vaccinations, person, updatedAt)
    io.writeVaccinations?.(next)
    setVaccinations(next)
    await persist(logs, null)
  }

  async function onSaveShout(input: {
    people: string[]
    series: number
    blob: Blob
    contentType: string
    ext: string
  }) {
    if (!logs) return
    if (!uploadShout) {
      setWarning('Para guardar el grito hace falta Supabase en este sitio.')
      return
    }
    setSavingShout(true)
    try {
      const stamp = Date.now()
      const updatedAt = new Date(stamp).toISOString()
      for (const person of input.people) {
        const url = await uploadShout({
          person,
          series: input.series,
          blob: input.blob,
          contentType: input.contentType,
          ext: input.ext,
          stamp,
        })
        noteShout({ person, series: input.series, url, updatedAt })
      }
      await persist(logs, null)
      setRecording(false)
    } catch (error) {
      setWarning(error instanceof Error ? error.message : 'No pude guardar el grito.')
    } finally {
      setSavingShout(false)
    }
  }

  const session = sessionId && logs ? athleteById(sessionId) : null

  return (
    <>
      {session ? (
        <SessionScreen
          athlete={session}
          today={today}
          initialRounds={roundsForEdit(logs ?? [], session.id, today)}
          shouts={shouts}
          onCancel={() => setSessionId(null)}
          onFinish={(rounds) => {
            const date = todayISO()
            setToday(date)
            void onSave(session.id, date, rounds)
            setSessionId(null)
          }}
        />
      ) : (
        <main className="wrap">
          <h1>{APP_TITLE}</h1>
          <p className="app-kicker">{APP_SUBTITLE}</p>
          {warning ? (
            <p className="sync-warning" role="status">
              {warning}
            </p>
          ) : null}
          <button type="button" className="primary log-btn shout-open" onClick={() => setRecording((open) => !open)}>
            Grabar grito de guerra
          </button>
          <nav className="month-nav" aria-label="Mes">
            <button type="button" className="mini" aria-label="Mes anterior" onClick={() => setMonth(shiftMonth(viewedMonth, -1))}>
              ‹
            </button>
            <p>{formatMonth(viewedMonth)}</p>
            <button
              type="button"
              className="mini"
              aria-label="Mes siguiente"
              disabled={viewedMonth >= monthOf(today)}
              onClick={() => setMonth(shiftMonth(viewedMonth, 1))}
            >
              ›
            </button>
          </nav>
          {recording ? (
            <ShoutRecorder shouts={shouts} busy={savingShout} onClose={() => setRecording(false)} onSave={onSaveShout} />
          ) : null}
          {logs ? (
            <div className="panels">
              {ATHLETES.map((athlete) => (
                <AthleteColumn
                  key={athlete.id}
                  athlete={athlete}
                  today={today}
                  month={viewedMonth}
                  logs={logs}
                  onSave={(date, rounds) => void onSave(athlete.id, date, rounds)}
                  onClear={(date) => void onClear(athlete.id, date)}
                  onPlan={() => setSessionId(athlete.id)}
                  goal={goals[athlete.id]}
                  onGoal={(next) => void onGoal(athlete.id, next)}
                  shots={athlete.id === 'martin' ? vaccinations.martin : undefined}
                  onSaveVaccination={athlete.id === 'martin' ? (date) => void onSaveVaccination(athlete.id, date) : undefined}
                  onClearVaccination={athlete.id === 'martin' ? () => void onClearVaccination(athlete.id) : undefined}
                />
              ))}
            </div>
          ) : null}
        </main>
      )}
      <PlateShatter fx={fx} />
    </>
  )
}
