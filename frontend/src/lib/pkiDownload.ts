import type { PKICertificate } from './pkiTypes'
import type { Queued } from './queuedRows'

/** Why a certificate can't be downloaded, if the page knows. A row with queued
 * changes doesn't show what is on the router, so there the backend answers. */
export function downloadProblem({ name, queued, hasPrivateKey, acme }: Queued<PKICertificate>): string | undefined {
  if (queued === 'new') return `${name} is only in the queue. Commit it first.`
  if (queued || hasPrivateKey) return
  if (acme.domainNames.length > 0) {
    return `${name} was requested with ACME. VyOS keeps the key of those outside of its configuration, so it can't be downloaded here.`
  }
  return `${name} has no private key on the router, so it can't be downloaded.`
}
