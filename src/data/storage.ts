import type { DayLog } from '../domain/logs.ts'
import { parseLogList } from '../domain/logs.ts'
import { normalizeStoreUrl } from './storeUrl.ts'
import { readSupabaseBoard, readSupabaseConfig, writeSupabaseBoard } from './supabase.ts'
import type { BoardIO } from './board.ts'

export const LOG_STORAGE_KEY = 'cindy-tracker.logs.v1'
export const SYNC_BASE_KEY = 'cindy-tracker.sync-base.v1'

export function readLocalLogs(): DayLog[] {
  try {
    const raw = localStorage.getItem(LOG_STORAGE_KEY)
    if (!raw) return []
    return parseLogList(JSON.parse(raw) as unknown)
  } catch {
    return []
  }
}

export function writeLocalLogs(logs: DayLog[]): void {
  localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify({ logs }))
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
export function createBrowserIO(): { io: BoardIO; configWarning: string | null } {
  const io: BoardIO = {
    readLocal: readLocalLogs,
    writeLocal: writeLocalLogs,
    readBase: readSyncBase,
    writeBase: writeSyncBase,
  }

  const supabase = readSupabaseConfig({
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
  })
  if (supabase.warning) return { io, configWarning: supabase.warning }
  if (supabase.config) {
    const config = supabase.config
    io.readRemote = () => readSupabaseBoard(config)
    io.writeRemote = (logs) => writeSupabaseBoard(config, logs)
    return { io, configWarning: null }
  }

  const raw = import.meta.env.VITE_SHARED_STORE_URL
  const text = typeof raw === 'string' ? raw : undefined
  const trimmed = (text ?? '').trim()
  const url = normalizeStoreUrl(text)

  if (!trimmed) return { io, configWarning: null }
  if (!url) {
    return {
      io,
      configWarning:
        'VITE_SHARED_STORE_URL no es una URL http(s). Sigo guardando en este teléfono.',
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

  io.writeRemote = async (logs) => {
    const response = await fetch(url, {
      method: 'PUT',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ logs }),
    })
    if (!response.ok) throw new Error(`PUT ${response.status}`)
  }

  return { io, configWarning: null }
}
