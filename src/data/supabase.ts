import { parseLogList, type BoardDocument, type DayLog } from '../domain/logs.ts'
import { shoutObjectPath, shoutPublicUrl } from './shoutStorage.ts'
import { RevisionConflict } from './board.ts'
import { normalizeStoreUrl } from './storeUrl.ts'

export const SUPABASE_ROW_ID = 'board'

export interface SupabaseConfig {
  url: string
  anonKey: string
}

export function readSupabaseConfig(env: {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
}): { config: SupabaseConfig | null; warning: string | null } {
  const urlText = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim() : ''
  const keyText = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : ''
  if (!urlText && !keyText) return { config: null, warning: null }
  const url = normalizeStoreUrl(urlText)
  if (!url || !keyText) {
    return {
      config: null,
      warning:
        'Para sincronizar hacen falta VITE_SUPABASE_URL (http o https) y VITE_SUPABASE_ANON_KEY. Sigo guardando en este teléfono.',
    }
  }
  return { config: { url, anonKey: keyText }, warning: null }
}

export function parseSupabaseBody(body: unknown): DayLog[] {
  if (Array.isArray(body)) {
    if (body.length === 0) return []
    const first = body[0]
    if (first && typeof first === 'object' && 'logs' in first) {
      return parseLogList((first as { logs: unknown }).logs)
    }
  }
  if (body && typeof body === 'object' && 'logs' in body) {
    return parseLogList((body as { logs: unknown }).logs)
  }
  return parseLogList(body)
}

function headers(anonKey: string, extra?: Record<string, string>): HeadersInit {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    Accept: 'application/json',
    ...extra,
  }
}

function boardUrl(config: SupabaseConfig, query: string): string {
  const url = new URL('/rest/v1/cindy_board', config.url)
  url.search = query
  return url.toString()
}

export async function readSupabaseBoard(config: SupabaseConfig): Promise<unknown> {
  const response = await fetch(boardUrl(config, 'id=eq.board&select=logs'), {
    method: 'GET',
    cache: 'no-store',
    headers: headers(config.anonKey),
  })
  if (!response.ok) throw new Error(`GET ${response.status}`)
  return (await response.json()) as unknown
}

/** Filtro PostgREST sobre el jsonb existente. Revisión 0 también matchea filas viejas sin el campo. */
export function revisionFilter(expectedRevision: number): string {
  if (expectedRevision <= 0) return 'or=(logs->>revision.eq.0,logs->>revision.is.null)'
  return `logs->>revision=eq.${expectedRevision}`
}

function storedLogs(board: BoardDocument, revision: number) {
  return {
    logs: board.logs,
    goals: board.goals,
    goalsUpdatedAt: board.goalsUpdatedAt,
    revision,
    shouts: board.shouts,
    shoutTimes: board.shoutTimes,
  }
}

async function representation(response: Response): Promise<unknown[]> {
  if (!response.ok) throw new Error(`${response.status}`)
  if (response.status === 204) return []
  const text = await response.text()
  if (!text) return []
  const body = JSON.parse(text) as unknown
  return Array.isArray(body) ? body : []
}

export async function writeSupabaseBoard(
  config: SupabaseConfig,
  board: BoardDocument,
  expectedRevision: number,
): Promise<void> {
  const nextRevision = expectedRevision + 1
  const patched = await fetch(boardUrl(config, `id=eq.${SUPABASE_ROW_ID}&${revisionFilter(expectedRevision)}`), {
    method: 'PATCH',
    cache: 'no-store',
    headers: headers(config.anonKey, {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    }),
    body: JSON.stringify({ logs: storedLogs(board, nextRevision) }),
  })
  const updated = await representation(patched)
  if (updated.length > 0) return
  if (expectedRevision > 0) throw new RevisionConflict()

  const inserted = await fetch(boardUrl(config, 'on_conflict=id'), {
    method: 'POST',
    cache: 'no-store',
    headers: headers(config.anonKey, {
      'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates,return=representation',
    }),
    body: JSON.stringify({ id: SUPABASE_ROW_ID, logs: storedLogs(board, nextRevision) }),
  })
  const created = await representation(inserted)
  if (created.length === 0) throw new RevisionConflict()
}

export const SHOUT_MAX_BYTES = 5 * 1024 * 1024

export async function uploadShoutObject(
  config: SupabaseConfig,
  person: string,
  series: number,
  body: Blob,
  contentType: string,
  ext: string,
  stamp: number,
): Promise<string> {
  if (body.size > SHOUT_MAX_BYTES) throw new Error('El grito pesa más de 5 MB.')
  const objectPath = shoutObjectPath(person, series, stamp, ext)
  const encoded = objectPath.split('/').map(encodeURIComponent).join('/')
  const endpoint = new URL(`/storage/v1/object/shouts/${encoded}`, config.url)
  const response = await fetch(endpoint, {
    method: 'POST',
    cache: 'no-store',
    headers: headers(config.anonKey, {
      'Content-Type': contentType,
      'x-upsert': 'true',
    }),
    body,
  })
  if (!response.ok) throw new Error(`No pude subir el grito (${response.status}).`)
  return shoutPublicUrl(config.url, objectPath)
}
