import { parseLogList, type BoardDocument, type DayLog } from '../domain/logs.ts'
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

export async function writeSupabaseBoard(config: SupabaseConfig, board: BoardDocument): Promise<void> {
  const response = await fetch(boardUrl(config, 'on_conflict=id'), {
    method: 'POST',
    cache: 'no-store',
    headers: headers(config.anonKey, {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    }),
    body: JSON.stringify({
      id: SUPABASE_ROW_ID,
      logs: {
        logs: board.logs,
        goals: board.goals,
        goalsUpdatedAt: board.goalsUpdatedAt,
      },
    }),
  })
  if (!response.ok) throw new Error(`POST ${response.status}`)
}
