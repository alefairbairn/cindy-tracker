import { useCallback, useEffect, useRef, useState } from 'react'
import { ATHLETES, athleteById, todayISO, type AthleteId, type PlateTone } from './domain/challenge.ts'
import { parseLogList, saveDay, type DayLog } from './domain/logs.ts'
import { roundsForEdit } from './domain/stats.ts'
import { loadBoard, saveBoard } from './data/board.ts'
import { createBrowserIO, LOG_STORAGE_KEY } from './data/storage.ts'
import { AthleteColumn } from './components/AthleteColumn.tsx'
import { PlateShatter } from './components/PlateShatter.tsx'
import { SessionScreen } from './components/SessionScreen.tsx'

function plateOf(id: AthleteId): PlateTone {
  return id === 'alejandro' ? 'blue' : 'red'
}

export default function App() {
  return <Board />
}

function Board() {
  const [io] = useState(() => createBrowserIO().io)
  const [logs, setLogs] = useState<DayLog[] | null>(null)
  const [mode, setMode] = useState<'local' | 'shared'>('local')
  const [fx, setFx] = useState<{ id: number; tone: PlateTone }>({ id: 0, tone: 'red' })
  const [today, setToday] = useState(() => todayISO())
  const [sessionId, setSessionId] = useState<AthleteId | null>(null)
  const saving = useRef(false)

  const refreshFromStore = useCallback(async () => {
    if (saving.current) return
    const snapshot = await loadBoard(io)
    if (saving.current) return
    setLogs(snapshot.logs)
    setMode(snapshot.mode)
  }, [io])

  useEffect(() => {
    let active = true
    void loadBoard(io).then((snapshot) => {
      if (!active) return
      setLogs(snapshot.logs)
      setMode(snapshot.mode)
    })
    return () => {
      active = false
    }
  }, [io])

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
    if (mode !== 'shared') return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      void refreshFromStore()
    }, 20000)
    return () => window.clearInterval(timer)
  }, [mode, refreshFromStore])

  async function onSave(athleteId: AthleteId, date: string, rounds: number) {
    if (!logs) return
    const result = saveDay(logs, { athleteId, date, rounds })
    if (!result.ok) return
    saving.current = true
    try {
      const saved = await saveBoard(io, result.logs)
      if (!saved.ok) return
      setLogs(saved.logs)
      setFx((current) => ({ id: current.id + 1, tone: plateOf(athleteId) }))
    } finally {
      saving.current = false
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
          onCancel={() => setSessionId(null)}
          onFinish={(rounds) => {
            void onSave(session.id, today, rounds)
            setSessionId(null)
          }}
        />
      ) : (
        <main className="wrap">
          <h1>Pepe vs Chule</h1>
          {logs ? (
            <div className="panels">
              {ATHLETES.map((athlete) => (
                <AthleteColumn
                  key={athlete.id}
                  athlete={athlete}
                  today={today}
                  logs={logs}
                  onSave={(date, rounds) => void onSave(athlete.id, date, rounds)}
                  onPlan={() => setSessionId(athlete.id)}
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
