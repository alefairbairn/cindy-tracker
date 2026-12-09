export function bundleName(source: string | null | undefined): string | null {
  if (!source) return null
  const match = source.match(/index-[A-Za-z0-9_-]+\.js/)
  return match?.[0] ?? null
}

export function shouldReloadForBundle(currentSrc: string | null | undefined, html: string): boolean {
  const current = bundleName(currentSrc)
  const remote = bundleName(html)
  if (!current || !remote) return false
  return current !== remote
}
