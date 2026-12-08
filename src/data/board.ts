import {
  DEFAULT_GOALS,
  logsEqual,
  mergeGoals,
  parseBoardDocument,
  type BoardDocument,
  type DayLog,
  type Goals,
} from '../domain/logs.ts'
import { mergeVaccinations, vaccinationsEqual, type Vaccinations } from '../domain/vaccinations.ts'
import { mergeSyncedBoard } from '../domain/sync.ts'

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
  vaccinations: Vaccinations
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

function goalsMatch(left: Goals, right: Goals): boolean {
  const ids = new Set<string>([...Object.keys(left), ...Object.keys(right)])
  for (const id of ids) {
    if (left[id as keyof Goals] !== right[id as keyof Goals]) return false
  }
  return true
}

function emptyResult(
  io: BoardIO,
  logs: DayLog[],
  goals: Pick<BoardDocument, 'goals' | 'goalsUpdatedAt'>,
): Pick<BoardDocument, 'logs' | 'goals' | 'goalsUpdatedAt' | 'revision' | 'vaccinations'> {
  return { logs, ...goals, revision: 0, vaccinations: localVaccinations(io) }
}

function synced(io: BoardIO, local: DayLog[], remoteBody: unknown): BoardDocument {
  const remote = parseBoardDocument(remoteBody)
  const base = io.readBase?.() ?? []
  const goals = mergeGoals({ logs: [], revision: 0, vaccinations: {}, ...localGoals(io) }, remote)
  return {
    logs: mergeSyncedBoard(base, local, remote.logs),
    goals: goals.goals,
    goalsUpdatedAt: goals.goalsUpdatedAt,
    revision: remote.revision,
    vaccinations: mergeVaccinations(localVaccinations(io), remote.vaccinations),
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

function sameRemote(board: BoardDocument, remote: BoardDocument): boolean {
  return (
    logsEqual(board.logs, remote.logs) &&
    goalsMatch(board.goals, remote.goals) &&
    board.goalsUpdatedAt === remote.goalsUpdatedAt &&
    vaccinationsEqual(board.vaccinations, remote.vaccinations)
  )
}

/**
 * Lee, mezcla y escribe con reintentos. No toca la base local: eso lo hace
 * quien ya aplicó el resultado a la pantalla, o saveBoard cuando la escritura salió.
 * `readLocal` se llama después de cada respuesta: una carga lenta no puede
 * seguir mirando la copia de antes de que otra carga actualizara la base.
 */
async function mergeAndWrite(io: BoardIO, readLocal: () => DayLog[]): Promise<BoardDocument> {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const remoteBody = await io.readRemote!()
    const local = readLocal()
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
    const merged = await mergeAndWrite(io, () => io.readLocal())
    return { ...merged, mode: 'shared', warning: null }
  } catch {
    return { ...emptyResult(io, io.readLocal(), localGoals(io)), mode: 'shared', warning: OFFLINE }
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
    const merged = await mergeAndWrite(io, () => logs)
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
