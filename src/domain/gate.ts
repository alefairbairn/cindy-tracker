/**
 * Traba de link compartido. No es una cuenta ni autenticación.
 * El código esperado sale de VITE_ACCESS_CODE y, por ser VITE_, queda
 * dentro del JavaScript que descarga el navegador.
 */
export const GATE_STORAGE_KEY = 'cindy-tracker.gate.v1'

export function accessCode(): string {
  const raw = import.meta.env.VITE_ACCESS_CODE
  return typeof raw === 'string' ? raw.trim() : ''
}

export function fingerprint(code: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < code.length; index += 1) {
    hash ^= code.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function codeMatches(typed: string, expected: string): boolean {
  if (!expected) return false
  return typed.trim() === expected
}

export function isGateOpen(stored: string | null, expected: string): boolean {
  if (!expected || !stored) return false
  return stored === fingerprint(expected)
}

export function readGateFlag(): string | null {
  try {
    return localStorage.getItem(GATE_STORAGE_KEY)
  } catch {
    return null
  }
}

export function writeGateFlag(expected: string): void {
  localStorage.setItem(GATE_STORAGE_KEY, fingerprint(expected))
}

export function clearGateFlag(): void {
  localStorage.removeItem(GATE_STORAGE_KEY)
}
