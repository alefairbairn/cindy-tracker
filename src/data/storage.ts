import { parseBoardDocument, parseLogList, type BoardDocument, type DayLog, type Goals, type ShoutMap, type ShoutTimes } from '../domain/logs.ts'
import { normalizeStoreUrl } from './storeUrl.ts'
import { readSupabaseBoard, readSupabaseConfig, uploadShoutObject, writeSupabaseBoard } from './supabase.ts'
import type { BoardIO } from './board.ts'

export const LOG_STORAGE_KEY = 'cindy-tracker.logs.v1'
export const SYNC_BASE_KEY = 'cindy-tracker.sync-base.v1'

function readLocalDocument(): BoardDocument {
  try {
    const raw = localStorage.getItem(LOG_STORAGE_KEY)
    if (!raw) return parseBoardDocument(null)
    return parseBoardDocument(JSON.parse(raw) as unknown)
  } catch {
    return parseBoardDocument(null)
  }
}

function writeLocalDocument(patch: Partial<BoardDocument>): void {
  const current = readLocalDocument()
  localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify({ ...current, ...patch }))
}

export function readLocalLogs(): DayLog[] {
  return readLocalDocument().logs
}

export function writeLocalLogs(logs: DayLog[]): void {
  writeLocalDocument({ logs })
}

export function readLocalGoals(): Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'> {
  const document = readLocalDocument()
  return { goals: document.goals, goalsUpdatedAt: document.goalsUpdatedAt }
}

export function writeLocalGoals(goals: Goals, goalsUpdatedAt: string): void {
  writeLocalDocument({ goals, goalsUpdatedAt })
}

export function readLocalShouts(): Pick<BoardDocument, 'shouts' | 'shoutTimes'> {
  const document = readLocalDocument()
  return { shouts: document.shouts, shoutTimes: document.shoutTimes }
}

export function writeLocalShouts(shouts: ShoutMap, shoutTimes: ShoutTimes): void {
  writeLocalDocument({ shouts, shoutTimes })
}

export interface ShoutUpload {
  (input: {
    person: string
    series: number
    blob: Blob
    contentType: string
    ext: string
    stamp: number
  }): Promise<string>
}

export function readSyncBase(): DayLog[] {
  try {
    const raw = localStorage.getItem(SYNC_BASE_KEY)
    if (!raw) return []
    return parseLogList(JSON.parse(raw) as unknown)
  } catch {
    return []
  }
}

export function writeSyncBase(logs: DayLog[]): void {
  localStorage.setItem(SYNC_BASE_KEY, JSON.stringify({ logs }))
}

/**
 * Sin variables de sync, el tablero vive en localStorage de este navegador.
 * Con Supabase, lee y escribe la fila `cindy_board` / `board`.
 * Si no, VITE_SHARED_STORE_URL hace GET y PUT de `{ logs }`.
 * Si el remoto no responde, queda la copia de este teléfono.
 */
export function createBrowserIO(): { io: BoardIO; configWarning: string | null; uploadShout: ShoutUpload | null } {
  const io: BoardIO = {
    readLocal: readLocalLogs,
    writeLocal: writeLocalLogs,
    readGoals: readLocalGoals,
    writeGoals: writeLocalGoals,
    readShouts: readLocalShouts,
    writeShouts: writeLocalShouts,
    readBase: readSyncBase,
    writeBase: writeSyncBase,
  }

  const supabase = readSupabaseConfig({
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
  })
  if (supabase.warning) return { io, configWarning: supabase.warning, uploadShout: null }
  if (supabase.config) {
    const config = supabase.config
    io.readRemote = () => readSupabaseBoard(config)
    io.writeRemote = (board, expectedRevision) => writeSupabaseBoard(config, board, expectedRevision)
    const uploadShout: ShoutUpload = (input) =>
      uploadShoutObject(config, input.person, input.series, input.blob, input.contentType, input.ext, input.stamp)
    return { io, configWarning: null, uploadShout }
  }

  const raw = import.meta.env.VITE_SHARED_STORE_URL
  const text = typeof raw === 'string' ? raw : undefined
  const trimmed = (text ?? '').trim()
  const url = normalizeStoreUrl(text)

  if (!trimmed) return { io, configWarning: null, uploadShout: null }
  if (!url) {
    return {
      io,
      configWarning:
        'VITE_SHARED_STORE_URL no es una URL http(s). Sigo guardando en este teléfono.',
      uploadShout: null,
    }
  }

  io.readRemote = async () => {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`GET ${response.status}`)
    return (await response.json()) as unknown
  }

  io.writeRemote = async (board) => {
    const response = await fetch(url, {
      method: 'PUT',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        logs: board.logs,
        goals: board.goals,
        goalsUpdatedAt: board.goalsUpdatedAt,
        shouts: board.shouts,
        shoutTimes: board.shoutTimes,
      }),
    })
    if (!response.ok) throw new Error(`PUT ${response.status}`)
  }

  return { io, configWarning: null, uploadShout: null }
}
