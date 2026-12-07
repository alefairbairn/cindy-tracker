import { useCallback, useEffect, useRef, useState } from 'react'
import { ATHLETES, advanceToday, athleteById, TODAY_ROLL_MS, todayISO, type AthleteId, type PlateTone } from './domain/challenge.ts'
import { clearDay, DEFAULT_GOALS, parseBoardDocument, saveDay, type DayLog, type Goals, type ShoutMap, type ShoutTimes } from './domain/logs.ts'
import { assignShout } from './domain/shouts.ts'
import { roundsForEdit } from './domain/stats.ts'
import { commitSnapshot, loadBoard, saveBoard, saveCelebration } from './data/board.ts'
import { createBrowserIO, LOG_STORAGE_KEY } from './data/storage.ts'
import { AthleteColumn } from './components/AthleteColumn.tsx'
import { ShoutRecorder } from './components/ShoutRecorder.tsx'
import { PlateShatter } from './components/PlateShatter.tsx'
import { SessionScreen } from './components/SessionScreen.tsx'

function plateOf(id: AthleteId): PlateTone {
  return id === 'alejandro' ? 'blue' : 'red'
}

export default function App() {
  return <Board />
}

function Board() {
  const [browser] = useState(() => createBrowserIO())
  const { io, uploadShout } = browser
  const [logs, setLogs] = useState<DayLog[] | null>(null)
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS)
  const [shouts, setShouts] = useState<ShoutMap>({})
  const [shoutTimes, setShoutTimes] = useState<ShoutTimes>({})
  const [recording, setRecording] = useState(false)
  const [savingShout, setSavingShout] = useState(false)
  const [mode, setMode] = useState<'local' | 'shared'>('local')
  const [fx, setFx] = useState<{ id: number; tone: PlateTone }>({ id: 0, tone: 'red' })
  const [today, setToday] = useState(() => todayISO())
  const [warning, setWarning] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<AthleteId | null>(null)
  const saving = useRef(false)

  const refreshFromStore = useCallback(async () => {
    if (saving.current) return
    const snapshot = await loadBoard(io)
    if (saving.current) return
    commitSnapshot(io, snapshot)
    setLogs(snapshot.logs)
    setGoals(snapshot.goals)
    setShouts(snapshot.shouts)
    setShoutTimes(snapshot.shoutTimes)
    setMode(snapshot.mode)
    setWarning(snapshot.warning)
  }, [io])

  useEffect(() => {
    let active = true
    void loadBoard(io).then((snapshot) => {
      if (!active || saving.current) return
      commitSnapshot(io, snapshot)
      setLogs(snapshot.logs)
      setGoals(snapshot.goals)
      setShouts(snapshot.shouts)
      setShoutTimes(snapshot.shoutTimes)
      setMode(snapshot.mode)
      setWarning(snapshot.warning)
    })
    return () => {
      active = false
    }
  }, [io])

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
        setShouts(document.shouts)
        setShoutTimes(document.shoutTimes)
      } catch {
        // Otra pestaña escribió algo que no es la pizarra.
      }
    }
    function onFocus() {
      syncToday()
      if (document.visibilityState === 'visible') void refreshFromStore()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('storage', onStorage)
    }
  }, [refreshFromStore])

  useEffect(() => {
    const timer = window.setInterval(() => setToday((shown) => advanceToday(shown)), TODAY_ROLL_MS)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (mode !== 'shared') return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      void refreshFromStore()
    }, 20000)
    return () => window.clearInterval(timer)
  }, [mode, refreshFromStore])

  async function persist(nextLogs: DayLog[], celebrate: AthleteId | null) {
    saving.current = true
    try {
      const saved = await saveBoard(io, nextLogs)
      if (!saved.ok) {
        setWarning(saved.warning)
        return
      }
      setLogs(saved.logs)
      setGoals(saved.goals)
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
    const goalsNext = { ...goals, [athleteId]: next }
    const updatedAt = new Date().toISOString()
    io.writeGoals?.(goalsNext, updatedAt)
    await persist(logs, null)
  }

  async function onClear(athleteId: AthleteId, date: string) {
    if (!logs) return
    await persist(clearDay(logs, athleteId, date), null)
  }

  async function onSave(athleteId: AthleteId, date: string, rounds: number) {
    if (!logs) return
    const result = saveDay(logs, { athleteId, date, rounds })
    if (!result.ok) return
    await persist(result.logs, athleteId)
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
      let next = { shouts, shoutTimes }
      for (const person of input.people) {
        const url = await uploadShout({
          person,
          series: input.series,
          blob: input.blob,
          contentType: input.contentType,
          ext: input.ext,
          stamp,
        })
        next = assignShout(next.shouts, next.shoutTimes, [person], input.series, url, updatedAt)
      }
      io.writeShouts?.(next.shouts, next.shoutTimes)
      setShouts(next.shouts)
      setShoutTimes(next.shoutTimes)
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
          <h1>Pepe vs Chule</h1>
          {warning ? (
            <p className="sync-warning" role="status">
              {warning}
            </p>
          ) : null}
          <button type="button" className="primary log-btn shout-open" onClick={() => setRecording((open) => !open)}>
            Grabar grito
          </button>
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
                  logs={logs}
                  onSave={(date, rounds) => void onSave(athlete.id, date, rounds)}
                  onClear={(date) => void onClear(athlete.id, date)}
                  onPlan={() => setSessionId(athlete.id)}
                  goal={goals[athlete.id]}
                  onGoal={(next) => void onGoal(athlete.id, next)}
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
