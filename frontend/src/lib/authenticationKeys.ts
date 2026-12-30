import type { Secret } from './configOps'

/** The authentication of an interface of RIP or OSPF. */
interface KeyAuthentication {
  /** "md5" for the keys, "plaintext-password" or others. */
  authentication: string
  password: Secret
  keys: { id: string; key: Secret }[]
}

/** The ID to suggest for another key. It is the highest one: RIP signs with the
 * lowest, and OSPF with the highest after a restart. */
export function nextKeyId(keys: { id: string }[]): string {
  const ids = keys.map(({ id }) => Number(id))
  const next = Math.max(0, ...ids.filter((id) => id <= 255)) + 1
  if (next <= 255) return String(next)
  let free = 1
  while (ids.includes(free)) free++
  return String(free)
}

/** Whether the other routers have to change their password or keys too.
 * `signsWith` tells whether the router uses a new key at once. */
export function changesPassword(
  before: KeyAuthentication,
  after: KeyAuthentication,
  signsWith: (id: number, oldIds: number[]) => boolean,
): boolean {
  if (before.authentication !== after.authentication) return true
  if (after.authentication === 'plaintext-password') return !!after.password
  if (after.authentication !== 'md5') return false
  const oldIds = before.keys.map(({ id }) => Number(id))
  return (
    before.keys.some(({ id }) => {
      const kept = after.keys.find((key) => key.id === id)
      return !kept || !!kept.key
    }) || after.keys.some(({ id }) => id.trim() !== '' && !oldIds.includes(Number(id)) && signsWith(Number(id), oldIds))
  )
}
