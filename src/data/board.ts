import {
  DEFAULT_GOALS,
  logsEqual,
  mergeGoals,
  parseBoardDocument,
  type BoardDocument,
  type DayLog,
  type Goals,
  type ShoutMap,
  type ShoutTimes,
} from '../domain/logs.ts'
import { mergeShoutMaps, shoutTimesEqual, shoutsEqual } from '../domain/shouts.ts'
import { mergeSyncedBoard } from '../domain/sync.ts'

export interface BoardIO {
  readLocal: () => DayLog[]
  writeLocal: (logs: DayLog[]) => void
  readGoals?: () => Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'>
  writeGoals?: (goals: Goals, goalsUpdatedAt: string) => void
  readShouts?: () => Pick<BoardDocument, 'shouts' | 'shoutTimes'>
  writeShouts?: (shouts: ShoutMap, shoutTimes: ShoutTimes) => void
  /** Última pizarra que este teléfono dejó sincronizada. Vacío si nunca sincronizó. */
  readBase?: () => DayLog[]
  writeBase?: (logs: DayLog[]) => void
  readRemote?: () => Promise<unknown>
  /** Escribe solo si el remoto sigue en `expectedRevision`. Si no, tira RevisionConflict. */
  writeRemote?: (board: BoardDocument, expectedRevision: number) => Promise<void>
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

function localShouts(io: BoardIO): Pick<BoardDocument, 'shouts' | 'shoutTimes'> {
  return io.readShouts?.() ?? { shouts: {}, shoutTimes: {} }
}

function emptyResult(
  io: BoardIO,
  logs: DayLog[],
  goals: Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'>,
): Pick<BoardDocument, 'logs' | 'goals' | 'goalsUpdatedAt' | 'revision' | 'shouts' | 'shoutTimes'> {
  return { logs, ...goals, revision: 0, ...localShouts(io) }
}

function synced(io: BoardIO, local: DayLog[], remoteBody: unknown): BoardDocument {
  const remote = parseBoardDocument(remoteBody)
  const base = io.readBase?.() ?? []
  const goals = mergeGoals({ logs: [], revision: 0, shouts: {}, shoutTimes: {}, ...localGoals(io) }, remote)
  const mine = localShouts(io)
  const shouts = mergeShoutMaps(mine.shouts, mine.shoutTimes, remote.shouts, remote.shoutTimes)
  return {
    logs: mergeSyncedBoard(base, local, remote.logs),
    goals: goals.goals,
    goalsUpdatedAt: goals.goalsUpdatedAt,
    revision: remote.revision,
    shouts: shouts.shouts,
    shoutTimes: shouts.shoutTimes,
  }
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
    io.writeShouts?.(board.shouts, board.shoutTimes)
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

function sameRemote(board: BoardDocument, remote: BoardDocument): boolean {
  return (
    logsEqual(board.logs, remote.logs) &&
    board.goals.eloy === remote.goals.eloy &&
    board.goals.alejandro === remote.goals.alejandro &&
    board.goalsUpdatedAt === remote.goalsUpdatedAt &&
    shoutsEqual(board.shouts, remote.shouts) &&
    shoutTimesEqual(board.shoutTimes, remote.shoutTimes)
  )
}

/**
 * Lee, mezcla y escribe con reintentos. No toca la base local: eso lo hace
 * quien ya aplicó el resultado a la pantalla, o saveBoard cuando la escritura salió.
 */
async function mergeAndWrite(io: BoardIO, local: DayLog[]): Promise<BoardDocument> {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const remoteBody = await io.readRemote!()
    const remote = parseBoardDocument(remoteBody)
    const merged = { ...synced(io, local, remoteBody), revision: remote.revision }
    if (sameRemote(merged, remote)) return merged
    try {
      await io.writeRemote!(merged, remote.revision)
      return { ...merged, revision: remote.revision + 1 }
    } catch (error) {
      if (!isRevisionConflict(error) || attempt === WRITE_ATTEMPTS - 1) throw error
    }
  }
  throw new RevisionConflict()
}

export async function loadBoard(io: BoardIO): Promise<BoardSnapshot> {
  const local = io.readLocal()
  const goals = localGoals(io)
  if (!io.readRemote || !io.writeRemote) {
    return { ...emptyResult(io, local, goals), mode: 'local', warning: null }
  }

  try {
    const merged = await mergeAndWrite(io, local)
    return { ...merged, mode: 'shared', warning: null }
  } catch {
    return { ...emptyResult(io, local, goals), mode: 'shared', warning: OFFLINE }
  }
}

/** Recién acá la base queda alineada con lo que la pantalla va a mostrar. */
export function commitSnapshot(io: BoardIO, board: BoardDocument): boolean {
  return remember(io, board)
}

export async function saveBoard(io: BoardIO, logs: DayLog[]): Promise<SaveResult> {
  let localOk = true
  try {
    io.writeLocal(logs)
  } catch {
    localOk = false
  }

  const goals = localGoals(io)
  if (!io.readRemote || !io.writeRemote) {
    return localOk
      ? { ok: true, warning: null, ...emptyResult(io, logs, goals) }
      : { ok: false, warning: SAVE_LOCAL, ...emptyResult(io, logs, goals) }
  }

  try {
    const merged = await mergeAndWrite(io, logs)
    const remembered = remember(io, merged)
    return {
      ok: true,
      warning: remembered ? null : SAVE_LOCAL_ONLY_REMOTE,
      ...merged,
    }
  } catch {
    return localOk
      ? { ok: true, warning: SAVE_REMOTE, ...emptyResult(io, logs, goals) }
      : { ok: false, warning: SAVE_NONE, ...emptyResult(io, logs, goals) }
  }
}
