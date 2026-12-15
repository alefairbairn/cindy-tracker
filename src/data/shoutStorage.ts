/** Ruta dentro del bucket `shouts`: persona/serie-N-timestamp.ext */
export function shoutObjectPath(person: string, series: number, stamp: number, ext: string): string {
  const safePerson = person.replace(/[^a-z0-9_-]/gi, '')
  const safeExt = ext.replace(/[^a-z0-9]/gi, '') || 'webm'
  return `${safePerson}/serie-${series}-${stamp}.${safeExt}`
}

export function shoutPublicUrl(baseUrl: string, objectPath: string): string {
  const base = baseUrl.replace(/\/$/, '')
  const encoded = objectPath.split('/').map((part) => encodeURIComponent(part)).join('/')
  return `${base}/storage/v1/object/public/shouts/${encoded}`
}
