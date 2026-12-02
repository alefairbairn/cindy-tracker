import { describe, expect, it } from 'vitest'
import { loadBoard, saveBoard, type BoardIO } from './board.ts'
import { DEFAULT_GOALS } from '../domain/logs.ts'
import type { DayLog } from '../domain/logs.ts'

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
    io.writeRemote = async (board) => {
      writes += 1
      if (options.failWrite) throw new Error('write')
      remote = board.logs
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
    })
    const saved = await saveBoard(env.io, [eloy, alejandroNewer])
    expect(saved).toMatchObject({ ok: true, warning: null, logs: [eloy, alejandroNewer] })
    expect(env.local()).toEqual([eloy, alejandroNewer])
  })

  it('mezcla local y remoto y empuja los días que faltan', async () => {
    const older = { ...eloy, rounds: 8, updatedAt: '2026-12-01T08:00:00.000Z' }
    const env = setup({ local: [eloy], remote: [older, alejandroNewer] })
    const snapshot = await loadBoard(env.io)
    expect(snapshot.mode).toBe('shared')
    expect(snapshot.warning).toBeNull()
    expect(snapshot.logs).toEqual([alejandroNewer, eloy])
    expect(env.remote()).toEqual([alejandroNewer, eloy])
    expect(env.writes()).toBe(1)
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
    const saved = await saveBoard(env.io, [eloy])
    expect(saved.ok).toBe(true)
    expect(saved.warning).toMatch(/almacén/)
    expect(env.local()).toEqual([eloy])
  })

  it('falla de verdad si no puede guardar en ningún lado', async () => {
    const env = setup({ remote: [], failWrite: true, failLocalWrite: true })
    const saved = await saveBoard(env.io, [eloy])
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
    env.io.writeGoals?.( { eloy: 22, alejandro: 20 }, '2026-12-02T12:00:00.000Z')
    const saved = await saveBoard(env.io, [eloy])
    expect(saved.logs).toEqual([eloy])
    expect(saved.goals).toEqual({ eloy: 22, alejandro: 20 })
    expect(env.remote()).toEqual([eloy])
  })

  it('no pisa el día que el otro teléfono cargó mientras tanto', async () => {
    const env = setup({ local: [], remote: [] })
    let base: DayLog[] = []
    env.io.readBase = () => base
    env.io.writeBase = (logs) => {
      base = logs
    }
    const first = await saveBoard(env.io, [eloy])
    expect(first.logs).toEqual([eloy])
    let remoteNow = [eloy, alejandroNewer]
    env.io.readRemote = async () => ({ logs: remoteNow })
    env.io.writeRemote = async (board) => {
      remoteNow = board.logs
    }
    const second = await saveBoard(env.io, [eloy])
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
    const saved = await saveBoard(env.io, [alejandroNewer])
    expect(saved.logs).toEqual([alejandroNewer])
    expect(env.remote()).toEqual([alejandroNewer])
  })
})
