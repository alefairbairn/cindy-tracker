import type { DayLog } from '../domain/logs.ts'
import { parseLogList } from '../domain/logs.ts'
import { normalizeStoreUrl } from './storeUrl.ts'
import type { BoardIO } from './board.ts'

export const LOG_STORAGE_KEY = 'cindy-tracker.logs.v1'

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

/**
 * Sin VITE_SHARED_STORE_URL, el tablero vive en localStorage de este navegador.
 * Con una URL http(s), GET lee y PUT guarda `{ logs }` en ese endpoint.
 * No hay servidor incluido: si la URL no está, o no responde, queda este teléfono.
 */
export function createBrowserIO(): { io: BoardIO; configWarning: string | null } {
  const raw = import.meta.env.VITE_SHARED_STORE_URL
  const text = typeof raw === 'string' ? raw : undefined
  const trimmed = (text ?? '').trim()
  const url = normalizeStoreUrl(text)
  const io: BoardIO = {
    readLocal: readLocalLogs,
    writeLocal: writeLocalLogs,
  }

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
