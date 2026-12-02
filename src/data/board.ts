import {
  DEFAULT_GOALS,
  logsEqual,
  mergeGoals,
  parseBoardDocument,
  type BoardDocument,
  type DayLog,
  type Goals,
} from '../domain/logs.ts'
import { mergeSyncedBoard } from '../domain/sync.ts'

export interface BoardIO {
  readLocal: () => DayLog[]
  writeLocal: (logs: DayLog[]) => void
  readGoals?: () => Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'>
  writeGoals?: (goals: Goals, goalsUpdatedAt: string) => void
  /** Última pizarra que este teléfono dejó sincronizada. Vacío si nunca sincronizó. */
  readBase?: () => DayLog[]
  writeBase?: (logs: DayLog[]) => void
  readRemote?: () => Promise<unknown>
  writeRemote?: (board: BoardDocument) => Promise<void>
}

export interface BoardSnapshot {
  logs: DayLog[]
  goals: Goals
  goalsUpdatedAt: string
  mode: 'local' | 'shared'
  warning: string | null
}

export interface SaveResult {
  ok: boolean
  warning: string | null
  logs: DayLog[]
  goals: Goals
  goalsUpdatedAt: string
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

function synced(io: BoardIO, local: DayLog[], remoteBody: unknown): BoardDocument {
  const remote = parseBoardDocument(remoteBody)
  const base = io.readBase?.() ?? []
  const goals = mergeGoals({ logs: [], ...localGoals(io) }, remote)
  return {
    logs: mergeSyncedBoard(base, local, remote.logs),
    goals: goals.goals,
    goalsUpdatedAt: goals.goalsUpdatedAt,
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
    board.goalsUpdatedAt === remote.goalsUpdatedAt
  )
}

export async function loadBoard(io: BoardIO): Promise<BoardSnapshot> {
  const local = io.readLocal()
  const goals = localGoals(io)
  if (!io.readRemote || !io.writeRemote) {
    return { logs: local, ...goals, mode: 'local', warning: null }
  }

  try {
    const remoteBody = await io.readRemote()
    const remote = parseBoardDocument(remoteBody)
    const merged = synced(io, local, remoteBody)
    if (!sameRemote(merged, remote)) {
      await io.writeRemote(merged)
    }
    remember(io, merged)
    return { ...merged, mode: 'shared', warning: null }
  } catch {
    return { logs: local, ...goals, mode: 'shared', warning: OFFLINE }
  }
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
      ? { ok: true, warning: null, logs, ...goals }
      : { ok: false, warning: SAVE_LOCAL, logs, ...goals }
  }

  try {
    const remoteBody = await io.readRemote()
    const remote = parseBoardDocument(remoteBody)
    const merged = synced(io, logs, remoteBody)
    if (!sameRemote(merged, remote)) {
      await io.writeRemote(merged)
    }
    const remembered = remember(io, merged)
    return {
      ok: true,
      warning: remembered ? null : SAVE_LOCAL_ONLY_REMOTE,
      ...merged,
    }
  } catch {
    return localOk
      ? { ok: true, warning: SAVE_REMOTE, logs, ...goals }
      : { ok: false, warning: SAVE_NONE, logs, ...goals }
  }
}
