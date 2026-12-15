import {
  DEFAULT_GOALS,
  parseBoardDocument,
  sanitizeLog,
  sortLogs,
  type BoardDocument,
  type DayLog,
  type Goals,
} from '../domain/logs.ts'
import type { Vaccinations } from '../domain/vaccinations.ts'
import type { ShoutMap, ShoutTimes } from '../domain/shouts.ts'
import {
  applyPendingDocument,
  emptyPending,
  type PendingChanges,
} from '../domain/sync.ts'

export interface BoardIO {
  readLocal: () => DayLog[]
  writeLocal: (logs: DayLog[]) => void
  readGoals?: () => Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'>
  writeGoals?: (goals: Goals, goalsUpdatedAt: string) => void
  readVaccinations?: () => Vaccinations
  writeVaccinations?: (vaccinations: Vaccinations) => void
  /** Última pizarra que este teléfono dejó sincronizada. Vacío si nunca sincronizó. */
  readBase?: () => DayLog[]
  writeBase?: (logs: DayLog[]) => void
  readPending?: () => PendingChanges
  writePending?: (pending: PendingChanges) => void
  readRemote?: () => Promise<unknown>
  /** Escribe el documento ya armado solo si el remoto sigue en `expectedRevision`. */
  writeRemote?: (document: Record<string, unknown>, expectedRevision: number) => Promise<void>
}

export class RevisionConflict extends Error {
  constructor() {
    super('La pizarra cambió en el otro teléfono')
    this.name = 'RevisionConflict'
  }
}

export function isRevisionConflict(error: unknown): boolean {
  return error instanceof RevisionConflict || (error instanceof Error && error.name === 'RevisionConflict')
}

export interface BoardSnapshot {
  logs: DayLog[]
  goals: Goals
  goalsUpdatedAt: string
  revision: number
  vaccinations: Vaccinations
  shouts: ShoutMap
  shoutTimes: ShoutTimes
  mode: 'local' | 'shared'
  warning: string | null
}

export interface SaveResult {
  ok: boolean
  warning: string | null
  logs: DayLog[]
  goals: Goals
  goalsUpdatedAt: string
  revision: number
  vaccinations: Vaccinations
  shouts: ShoutMap
  shoutTimes: ShoutTimes
}

const WRITE_ATTEMPTS = 5

export function saveCelebration(result: Pick<SaveResult, 'ok' | 'warning'>): boolean {
  return result.ok && result.warning === null
}

const OFFLINE =
  'No llegué al almacén compartido. Lo que ves es lo de este teléfono.'
const SAVE_REMOTE =
  'Quedó en este teléfono, pero el almacén compartido no respondió.'
const SAVE_LOCAL_ONLY_REMOTE =
  'Llegó al almacén compartido, pero este teléfono no guardó copia.'
const SAVE_NONE = 'No pude guardar ni acá ni en el almacén compartido.'
const SAVE_LOCAL = 'Este teléfono no dejó guardar. Capaz el navegador bloquea el almacenamiento.'

function localGoals(io: BoardIO): Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'> {
  return io.readGoals?.() ?? { goals: { ...DEFAULT_GOALS }, goalsUpdatedAt: '' }
}

function localVaccinations(io: BoardIO): Vaccinations {
  return io.readVaccinations?.() ?? {}
}

function emptyResult(
  io: BoardIO,
  logs: DayLog[],
  goals: Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'>,
): Pick<BoardDocument, 'logs' | 'goals' | 'goalsUpdatedAt' | 'revision' | 'vaccinations' | 'shouts' | 'shoutTimes'> {
  return { logs, ...goals, revision: 0, vaccinations: localVaccinations(io), shouts: {}, shoutTimes: {} }
}

function pendingOf(io: BoardIO): PendingChanges {
  return io.readPending?.() ?? emptyPending()
}

function shownLogs(server: DayLog[], pending: PendingChanges): DayLog[] {
  const applied = applyPendingDocument({ logs: server }, pending).document.logs
  const clean: DayLog[] = []
  if (!Array.isArray(applied)) return server
  for (const item of applied) {
    const log = sanitizeLog(item)
    if (log) clean.push(log)
  }
  return sortLogs(clean)
}

function remember(io: BoardIO, board: BoardDocument): boolean {
  let localOk = true
  try {
    io.writeLocal(board.logs)
  } catch {
    localOk = false
  }
  try {
    io.writeGoals?.(board.goals, board.goalsUpdatedAt)
  } catch {
    localOk = false
  }
  try {
    io.writeVaccinations?.(board.vaccinations)
  } catch {
    localOk = false
  }
  try {
    io.writeBase?.(board.logs)
  } catch {
    // La base es solo para el próximo merge.
  }
  return localOk
}

function snapshotFrom(remoteBody: unknown, pending: PendingChanges, revisionBump: number): BoardDocument {
  const applied = applyPendingDocument(remoteBody, pending)
  const parsed = parseBoardDocument(applied.document)
  return {
    ...parsed,
    logs: shownLogs(parsed.logs, pending),
    revision: parsed.revision + revisionBump,
  }
}

async function writePending(io: BoardIO, pending: PendingChanges): Promise<BoardDocument> {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const remoteBody = await io.readRemote!()
    const applied = applyPendingDocument(remoteBody, pending)
    if (!applied.changed) return snapshotFrom(remoteBody, emptyPending(), 0)
    try {
      await io.writeRemote!(applied.document, applied.revision)
      return snapshotFrom(applied.document, emptyPending(), 1)
    } catch (error) {
      if (!isRevisionConflict(error) || attempt === WRITE_ATTEMPTS - 1) throw error
    }
  }
  throw new RevisionConflict()
}

export async function loadBoard(io: BoardIO): Promise<BoardSnapshot> {
  const local = io.readLocal()
  const goals = localGoals(io)
  const pending = pendingOf(io)
  if (!io.readRemote || !io.writeRemote) {
    return { ...emptyResult(io, shownLogs(local, pending), goals), mode: 'local', warning: null }
  }

  try {
    const remoteBody = await io.readRemote()
    const snapshot = snapshotFrom(remoteBody, pending, 0)
    return { ...snapshot, mode: 'shared', warning: null }
  } catch {
    return { ...emptyResult(io, shownLogs(io.readLocal(), pending), localGoals(io)), mode: 'shared', warning: OFFLINE }
  }
}

/** Una carga vieja no pisa un guardado o una carga más nueva, ni una revisión que ya vimos. */
export function shouldApplyRemoteSnapshot(input: {
  ticket: number
  epoch: number
  saving: boolean
  seenRevision: number
  nextRevision: number
}): boolean {
  if (input.ticket !== input.epoch || input.saving) return false
  return input.nextRevision >= input.seenRevision
}

/** Recién acá la base queda alineada con lo que la pantalla va a mostrar. */
export function commitSnapshot(io: BoardIO, board: BoardDocument): boolean {
  return remember(io, board)
}

export async function saveBoard(io: BoardIO, pending: PendingChanges): Promise<SaveResult> {
  const display = shownLogs(io.readLocal(), pending)
  let localOk = true
  try {
    io.writeLocal(display)
  } catch {
    localOk = false
  }

  const goals = localGoals(io)
  if (!io.readRemote || !io.writeRemote) {
    return localOk
      ? { ok: true, warning: null, ...emptyResult(io, display, goals) }
      : { ok: false, warning: SAVE_LOCAL, ...emptyResult(io, display, goals) }
  }

  try {
    const merged = await writePending(io, pending)
    const remembered = remember(io, merged)
    return {
      ok: true,
      warning: remembered ? null : SAVE_LOCAL_ONLY_REMOTE,
      ...merged,
    }
  } catch {
    return localOk
      ? { ok: true, warning: SAVE_REMOTE, ...emptyResult(io, display, goals) }
      : { ok: false, warning: SAVE_NONE, ...emptyResult(io, display, goals) }
  }
}
