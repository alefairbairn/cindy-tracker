import { describe, expect, it } from 'vitest'
import { commitSnapshot, loadBoard, RevisionConflict, saveBoard, saveCelebration, type BoardIO } from './board.ts'
import { DEFAULT_GOALS } from '../domain/logs.ts'
import type { DayLog } from '../domain/logs.ts'
import type { PendingChanges } from '../domain/sync.ts'

function changes(logs: DayLog[]): PendingChanges {
  return { logs, goals: [], vaccinations: [], shouts: [] }
}

const eloy: DayLog = {
  athleteId: 'eloy',
  date: '2026-12-01',
  rounds: 12,
  updatedAt: '2026-12-01T10:00:00.000Z',
}

const alejandroNewer: DayLog = {
  athleteId: 'alejandro',
  date: '2026-12-03',
  rounds: 15,
  updatedAt: '2026-12-03T10:00:00.000Z',
}

function setup(options: {
  local?: DayLog[]
  remote?: DayLog[]
  failRead?: boolean
  failWrite?: boolean
  failLocalWrite?: boolean
} = {}) {
  let local = options.local ?? []
  let remote = options.remote ?? []
  let writes = 0
  const hasRemote = options.remote !== undefined || options.failRead === true || options.failWrite === true
  const io: BoardIO = {
    readLocal: () => local,
    writeLocal: (logs) => {
      if (options.failLocalWrite) throw new Error('quota')
      local = logs
    },
  }
  if (hasRemote) {
    io.readRemote = async () => {
      if (options.failRead) throw new Error('read')
      return { logs: remote }
    }
    io.writeRemote = async (document) => {
      writes += 1
      if (options.failWrite) throw new Error('write')
      remote = document.logs as DayLog[]
    }
  }
  return {
    io,
    local: () => local,
    remote: () => remote,
    writes: () => writes,
  }
}

describe('capa de datos', () => {
  it('sin remoto usa solo la copia local', async () => {
    const env = setup({ local: [eloy] })
    const snapshot = await loadBoard(env.io)
    expect(snapshot).toEqual({
      logs: [eloy],
      goals: DEFAULT_GOALS,
      goalsUpdatedAt: '',
      mode: 'local',
      warning: null,
      revision: 0,
      vaccinations: {},
      shouts: {},
      shoutTimes: {},
    })
    const saved = await saveBoard(env.io, changes([eloy, alejandroNewer]))
    expect(saved).toMatchObject({ ok: true, warning: null, logs: [alejandroNewer, eloy] })
    expect(env.local()).toEqual([alejandroNewer, eloy])
  })

  it('un refresco no empuja los días viejos de este teléfono', async () => {
    const older = { ...eloy, rounds: 8, updatedAt: '2026-12-01T08:00:00.000Z' }
    const env = setup({ local: [eloy], remote: [older, alejandroNewer] })
    const snapshot = await loadBoard(env.io)
    expect(snapshot.mode).toBe('shared')
    expect(snapshot.warning).toBeNull()
    expect(snapshot.logs).toEqual([older, alejandroNewer].sort((a, b) => (a.athleteId < b.athleteId ? -1 : 1)))
    expect(env.remote()).toEqual([older, alejandroNewer])
    expect(env.writes()).toBe(0)
  })

  it('no reescribe el remoto si ya está igual', async () => {
    const env = setup({ local: [], remote: [alejandroNewer] })
    const snapshot = await loadBoard(env.io)
    expect(snapshot.logs).toEqual([alejandroNewer])
    expect(env.writes()).toBe(0)
  })

  it('si el remoto no responde, muestra la copia del teléfono', async () => {
    const env = setup({ local: [eloy], remote: [], failRead: true })
    const snapshot = await loadBoard(env.io)
    expect(snapshot.mode).toBe('shared')
    expect(snapshot.logs).toEqual([eloy])
    expect(snapshot.warning).toMatch(/teléfono/)
  })

  it('avisa si el PUT falla pero la copia local quedó', async () => {
    const env = setup({ local: [], remote: [], failWrite: true })
    const saved = await saveBoard(env.io, changes([eloy]))
    expect(saved.ok).toBe(true)
    expect(saved.warning).toMatch(/almacén/)
    expect(env.local()).toEqual([eloy])
  })

  it('falla de verdad si no puede guardar en ningún lado', async () => {
    const env = setup({ remote: [], failWrite: true, failLocalWrite: true })
    const saved = await saveBoard(env.io, changes([eloy]))
    expect(saved.ok).toBe(false)
    expect(saved.warning).toMatch(/ni acá ni en el almacén/)
  })

  it('no pierde el día de Supabase al refrescar', async () => {
    const painted = {
      athleteId: 'alejandro' as const,
      date: '2026-12-01',
      rounds: 12,
      updatedAt: '2026-12-02T03:59:30.898Z',
    }
    const env = setup({ local: [painted], remote: [] })
    env.io.readBase = () => [painted]
    env.io.readRemote = async () => [{ logs: [painted] }]
    const snapshot = await loadBoard(env.io)
    expect(snapshot.logs).toEqual([painted])
    expect(snapshot.goals).toEqual(DEFAULT_GOALS)
  })

  it('guarda la meta más nueva sin tocar los días', async () => {
    const env = setup({ local: [eloy], remote: [eloy] })
    let storedGoals = { goals: DEFAULT_GOALS, goalsUpdatedAt: '2026-12-01T00:00:00.000Z' }
    env.io.readGoals = () => storedGoals
    env.io.writeGoals = (goals, goalsUpdatedAt) => {
      storedGoals = { goals, goalsUpdatedAt }
    }
    env.io.readBase = () => [eloy]
    env.io.writeGoals?.({ eloy: 22, alejandro: 20, martin: 5 }, '2026-12-02T12:00:00.000Z')
    const saved = await saveBoard(env.io, {
      logs: [],
      goals: [{ athleteId: 'eloy', value: 22, updatedAt: '2026-12-02T12:00:00.000Z' }],
      vaccinations: [],
      shouts: [],
    })
    expect(saved.logs).toEqual([eloy])
    expect(saved.goals).toEqual({ eloy: 22, alejandro: 20, martin: 5 })
    expect(env.remote()).toEqual([eloy])
  })

  it('no pisa el día que el otro teléfono cargó mientras tanto', async () => {
    const env = setup({ local: [], remote: [] })
    let base: DayLog[] = []
    env.io.readBase = () => base
    env.io.writeBase = (logs) => {
      base = logs
    }
    const first = await saveBoard(env.io, changes([eloy]))
    expect(first.logs).toEqual([eloy])
    let remoteNow = [eloy, alejandroNewer]
    env.io.readRemote = async () => ({ logs: remoteNow })
    env.io.writeRemote = async (document) => {
      remoteNow = document.logs as DayLog[]
    }
    const second = await saveBoard(env.io, changes([eloy]))
    expect(second.logs).toEqual([alejandroNewer, eloy])
    expect(remoteNow.map((log) => log.athleteId).sort()).toEqual(['alejandro', 'eloy'])
  })

  it('borra en los dos lados si el otro no editó ese día', async () => {
    const env = setup({ local: [eloy, alejandroNewer], remote: [eloy, alejandroNewer] })
    let base = [eloy, alejandroNewer]
    env.io.readBase = () => base
    env.io.writeBase = (logs) => {
      base = logs
    }
    const saved = await saveBoard(env.io, changes([alejandroNewer]))
    expect(saved.logs.map((log) => log.athleteId).sort()).toEqual(['alejandro', 'eloy'])
    expect(env.remote().map((log) => log.athleteId).sort()).toEqual(['alejandro', 'eloy'])
  })

  it('no adelanta la base hasta confirmar el refresco, así un guardado viejo no borra', async () => {
    const env = setup({ local: [eloy], remote: [eloy, alejandroNewer] })
    let base = [eloy]
    env.io.readBase = () => base
    env.io.writeBase = (logs) => {
      base = logs
    }
    const snapshot = await loadBoard(env.io)
    expect(snapshot.logs).toEqual([alejandroNewer, eloy])
    expect(base).toEqual([eloy])
    const saved = await saveBoard(env.io, changes([eloy]))
    expect(saved.logs).toEqual([alejandroNewer, eloy])
    commitSnapshot(env.io, snapshot)
    expect(base).toEqual([alejandroNewer, eloy])
  })

  it('si el remoto falla no festeja, no mueve la base y el refresco reintenta', async () => {
    let fail = true
    let remote: DayLog[] = []
    let base: DayLog[] = []
    const io: BoardIO = {
      readLocal: () => remote,
      writeLocal: (logs) => {
        remote = logs
      },
      readBase: () => base,
      writeBase: (logs) => {
        base = logs
      },
      readRemote: async () => ({ logs: base.length ? remote : [], revision: 0 }),
      writeRemote: async (document) => {
        if (fail) throw new Error('write')
        remote = document.logs as DayLog[]
      },
    }
    const saved = await saveBoard(io, changes([eloy]))
    expect(saved.ok).toBe(true)
    expect(saved.warning).toMatch(/almacén/)
    expect(saveCelebration(saved)).toBe(false)
    expect(base).toEqual([])
    expect(remote).toEqual([eloy])
    fail = false
    const retried = await saveBoard(io, changes([eloy]))
    expect(retried.warning).toBeNull()
    expect(remote).toEqual([eloy])
    io.readRemote = async () => ({ logs: remote, revision: 1 })
    const snapshot = await loadBoard(io)
    expect(snapshot.warning).toBeNull()
    expect(snapshot.logs).toEqual([eloy])
  })

  it('reintenta si el otro teléfono escribió en el medio', async () => {
    let revision = 0
    let remote: DayLog[] = []
    let raced = false
    const io: BoardIO = {
      readLocal: () => [eloy],
      writeLocal: () => {},
      readRemote: async () => ({ logs: remote, revision, goals: DEFAULT_GOALS, goalsUpdatedAt: '' }),
      writeRemote: async (document, expected) => {
        if (!raced) {
          raced = true
          revision = 1
          remote = [alejandroNewer]
          throw new RevisionConflict()
        }
        if (expected !== revision) throw new RevisionConflict()
        revision = expected + 1
        remote = document.logs as DayLog[]
      },
    }
    const saved = await saveBoard(io, changes([eloy]))
    expect(saved.warning).toBeNull()
    expect(saved.logs).toEqual([alejandroNewer, eloy])
    expect(remote).toEqual([alejandroNewer, eloy])
    expect(revision).toBe(2)
  })

  it('dos teléfonos guardando días distintos se quedan con los dos', async () => {
    let store = { logs: [] as DayLog[], revision: 0 }
    let reads = 0
    let release: () => void = () => {}
    const bothRead = new Promise<void>((resolve) => {
      release = resolve
    })
    function client(mine: DayLog[]): BoardIO {
      let local = mine
      return {
        readLocal: () => local,
        writeLocal: (logs) => {
          local = logs
        },
        readBase: () => [],
        readRemote: async () => {
          const body = { logs: store.logs, revision: store.revision, goals: DEFAULT_GOALS, goalsUpdatedAt: '' }
          reads += 1
          if (reads === 2) release()
          return body
        },
        writeRemote: async (document, expected) => {
          await bothRead
          if (expected !== store.revision) throw new RevisionConflict()
          store = { logs: document.logs as DayLog[], revision: expected + 1 }
        },
      }
    }
    const [left, right] = await Promise.all([
      saveBoard(client([eloy]), changes([eloy])),
      saveBoard(client([alejandroNewer]), changes([alejandroNewer])),
    ])
    expect(left.warning).toBeNull()
    expect(right.warning).toBeNull()
    expect([...store.logs].sort((a, b) => (a.athleteId < b.athleteId ? -1 : 1))).toEqual([alejandroNewer, eloy])
    expect(store.revision).toBe(2)
  })
})
