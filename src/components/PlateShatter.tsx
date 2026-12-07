import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import type { PlateTone } from '../domain/challenge.ts'

interface Shard {
  red: string
  black: string
  dx: number
  dy: number
  rot: number
}

const CX = 100
const CY = 100
const SHARD_COUNT = 8

function ringWedge(index: number, inner: number, outer: number): string {
  const gap = 0.035
  const start = (index / SHARD_COUNT) * Math.PI * 2 - Math.PI / 2 + gap
  const end = ((index + 1) / SHARD_COUNT) * Math.PI * 2 - Math.PI / 2 - gap
  const point = (radius: number, angle: number) => [
    CX + radius * Math.cos(angle),
    CY + radius * Math.sin(angle),
  ]
  const [x0, y0] = point(outer, start)
  const [x1, y1] = point(outer, end)
  const [xi1, yi1] = point(inner, end)
  const [xi0, yi0] = point(inner, start)
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${outer} ${outer} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} L ${xi1.toFixed(2)} ${yi1.toFixed(2)} A ${inner} ${inner} 0 0 0 ${xi0.toFixed(2)} ${yi0.toFixed(2)} Z`
}

function buildShards(): Shard[] {
  return Array.from({ length: SHARD_COUNT }, (_, index) => {
    const mid = ((index + 0.5) / SHARD_COUNT) * Math.PI * 2 - Math.PI / 2
    return {
      red: ringWedge(index, 42, 96),
      black: ringWedge(index, 18, 42),
      dx: Math.round(Math.cos(mid) * 168),
      dy: Math.round(Math.sin(mid) * 168),
      rot: (index % 2 === 0 ? 1 : -1) * (48 + index * 18),
    }
  })
}

const SHARDS = buildShards()

const DUST: Array<[number, number]> = [
  [-36, -96],
  [48, -110],
  [-88, -24],
  [96, -8],
  [-104, 46],
  [112, 58],
  [-18, 96],
  [34, 108],
  [-58, -58],
  [70, -48],
  [8, -132],
  [-124, 12],
]

const COLORS: Record<PlateTone, { outer: string; edge: string }> = {
  red: { outer: '#e10600', edge: '#ff6a6a' },
  blue: { outer: '#0b5bd3', edge: '#8cbcff' },
  violet: { outer: '#9b59ff', edge: '#d7c2ff' },
}

function ShatterLayer({ tone }: { tone: PlateTone }) {
  const palette = COLORS[tone]
  return (
    <div className="shatter-layer" data-tone={tone} aria-hidden="true">
      <div className="shatter-stage">
        {SHARDS.map((shard, index) => (
          <svg
            key={index}
            className="shard"
            viewBox="0 0 200 200"
            style={
              {
                '--dx': `${shard.dx}px`,
                '--dy': `${shard.dy}px`,
                '--rot': `${shard.rot}deg`,
                animationDelay: `${index * 12}ms`,
              } as CSSProperties
            }
          >
            <path d={shard.red} fill={palette.outer} stroke={palette.edge} strokeWidth="1.5" />
            <path d={shard.black} fill="#161616" />
          </svg>
        ))}
        <div className="hub">{tone === 'blue' ? '20' : '25'}</div>
        {DUST.map(([x, y], index) => (
          <span
            key={index}
            className="dust"
            style={
              {
                '--dx': `${x}px`,
                '--dy': `${y}px`,
                animationDelay: `${index * 16}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  )
}

export function PlateShatter({ fx }: { fx: { id: number; tone: PlateTone } }) {
  const [hiddenId, setHiddenId] = useState(0)

  useEffect(() => {
    if (fx.id === 0) return
    const timeout = window.setTimeout(() => setHiddenId(fx.id), 980)
    return () => window.clearTimeout(timeout)
  }, [fx.id])

  if (fx.id === 0 || hiddenId === fx.id) return null
  return <ShatterLayer key={fx.id} tone={fx.tone} />
}
