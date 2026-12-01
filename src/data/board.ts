import { logsEqual, mergeLogs, parseLogList, type DayLog } from '../domain/logs.ts'

export interface BoardIO {
  readLocal: () => DayLog[]
  writeLocal: (logs: DayLog[]) => void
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
}

const OFFLINE =
  'No llegué al almacén compartido. Lo que ves es lo de este teléfono.'
const SAVE_REMOTE =
  'Quedó en este teléfono, pero el almacén compartido no respondió.'
const SAVE_LOCAL_ONLY_REMOTE =
  'Llegó al almacén compartido, pero este teléfono no guardó copia.'
const SAVE_NONE = 'No pude guardar ni acá ni en el almacén compartido.'
const SAVE_LOCAL = 'Este teléfono no dejó guardar. Capaz el navegador bloquea el almacenamiento.'

export async function loadBoard(io: BoardIO): Promise<BoardSnapshot> {
  const local = io.readLocal()
  if (!io.readRemote || !io.writeRemote) {
    return { logs: local, mode: 'local', warning: null }
  }

  try {
    const remote = parseLogList(await io.readRemote())
    const merged = mergeLogs(local, remote)
    if (!logsEqual(merged, remote)) {
      await io.writeRemote(merged)
    }
    try {
      io.writeLocal(merged)
    } catch {
      // La copia local es una caché. Si falla, igual mostramos lo mezclado.
    }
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

  if (!io.writeRemote) {
    return localOk ? { ok: true, warning: null } : { ok: false, warning: SAVE_LOCAL }
  }

  try {
    await io.writeRemote(logs)
    return {
      ok: true,
      warning: localOk ? null : SAVE_LOCAL_ONLY_REMOTE,
    }
  } catch {
    return localOk ? { ok: true, warning: SAVE_REMOTE } : { ok: false, warning: SAVE_NONE }
  }
}
