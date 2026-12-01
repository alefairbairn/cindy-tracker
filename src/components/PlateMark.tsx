import type { PlateTone } from '../domain/challenge.ts'

export function PlateMark({ tone, size = 48 }: { tone: PlateTone; size?: number }) {
  const color = tone === 'blue' ? '#0b5bd3' : '#e10600'
  return (
    <svg className="plate-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill={color} />
      <circle cx="32" cy="32" r="30" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="2" />
      <circle cx="32" cy="32" r="17" fill="#141414" />
      <circle cx="32" cy="32" r="6.5" fill="#070707" />
      <circle cx="32" cy="32" r="24" fill="none" stroke="#fff" strokeOpacity="0.18" strokeWidth="1.5" />
    </svg>
  )
}
