import { logsEqual, parseLogList, type DayLog } from '../domain/logs.ts'
import { mergeSyncedBoard } from '../domain/sync.ts'

export interface BoardIO {
  readLocal: () => DayLog[]
  writeLocal: (logs: DayLog[]) => void
  /** Última pizarra que este teléfono dejó sincronizada. Vacío si nunca sincronizó. */
  readBase?: () => DayLog[]
  writeBase?: (logs: DayLog[]) => void
  readRemote?: () => Promise<unknown>
  writeRemote?: (logs: DayLog[]) => Promise<void>
}

export interface BoardSnapshot {
  logs: DayLog[]
  mode: 'local' | 'shared'
  warning: string | null
}

export interface SaveResult {
  ok: boolean
  warning: string | null
  logs: DayLog[]
}

const OFFLINE =
  'No llegué al almacén compartido. Lo que ves es lo de este teléfono.'
const SAVE_REMOTE =
  'Quedó en este teléfono, pero el almacén compartido no respondió.'
const SAVE_LOCAL_ONLY_REMOTE =
  'Llegó al almacén compartido, pero este teléfono no guardó copia.'
const SAVE_NONE = 'No pude guardar ni acá ni en el almacén compartido.'
const SAVE_LOCAL = 'Este teléfono no dejó guardar. Capaz el navegador bloquea el almacenamiento.'

function synced(io: BoardIO, local: DayLog[], remoteBody: unknown): DayLog[] {
  const remote = parseLogList(remoteBody)
  const base = io.readBase?.() ?? []
  return mergeSyncedBoard(base, local, remote)
}

function remember(io: BoardIO, logs: DayLog[]): boolean {
  let localOk = true
  try {
    io.writeLocal(logs)
  } catch {
    localOk = false
  }
  try {
    io.writeBase?.(logs)
  } catch {
    // La base es solo para el próximo merge. La pizarra igual quedó en local o remoto.
  }
  return localOk
}

export async function loadBoard(io: BoardIO): Promise<BoardSnapshot> {
  const local = io.readLocal()
  if (!io.readRemote || !io.writeRemote) {
    return { logs: local, mode: 'local', warning: null }
  }

  try {
    const remoteBody = await io.readRemote()
    const remote = parseLogList(remoteBody)
    const merged = synced(io, local, remoteBody)
    if (!logsEqual(merged, remote)) {
      await io.writeRemote(merged)
    }
    remember(io, merged)
    return { logs: merged, mode: 'shared', warning: null }
  } catch {
    return { logs: local, mode: 'shared', warning: OFFLINE }
  }
}

export async function saveBoard(io: BoardIO, logs: DayLog[]): Promise<SaveResult> {
  let localOk = true
  try {
    io.writeLocal(logs)
  } catch {
    localOk = false
  }

  if (!io.readRemote || !io.writeRemote) {
    return localOk
      ? { ok: true, warning: null, logs }
      : { ok: false, warning: SAVE_LOCAL, logs }
  }

  try {
    const remoteBody = await io.readRemote()
    const remote = parseLogList(remoteBody)
    const merged = synced(io, logs, remoteBody)
    if (!logsEqual(merged, remote)) {
      await io.writeRemote(merged)
    }
    const remembered = remember(io, merged)
    return {
      ok: true,
      warning: remembered ? null : SAVE_LOCAL_ONLY_REMOTE,
      logs: merged,
    }
  } catch {
    return localOk
      ? { ok: true, warning: SAVE_REMOTE, logs }
      : { ok: false, warning: SAVE_NONE, logs }
  }
}
