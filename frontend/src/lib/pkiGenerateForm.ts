import type { PendingChange } from '../store/pendingChanges'
import { ipAddressError } from './fieldChecks'
import { blankCAFormValues, caFormToOps } from './pkiCAForm'
import { blankCertificateFormValues, certificateFormToOps } from './pkiCertificateForm'
import { pkiCAPath } from './pkiParse'
import { startsWith, type Queued } from './queuedRows'
import type { ConfigOp, GeneratedCertificate, PKICertificateKind, PKIExpiryEntry } from './vyosApi'

/** Some browsers refuse server certificates that are valid for longer. */
export const BROWSER_MAX_DAYS = 398

/** The ops for a new CA or certificate, as if it was pasted. */
export function generatedToOps(
  kind: PKICertificateKind,
  name: string,
  { certificate, privateKey }: GeneratedCertificate,
): ConfigOp[] {
  return kind === 'ca'
    ? caFormToOps(name, undefined, { ...blankCAFormValues(), certificate, privateKey })
    : certificateFormToOps(name, undefined, { ...blankCertificateFormValues(), certificate, privateKey })
}

/** Why a CA can't sign anything now. The backend signs with what is on the
 * router, so queued changes don't count yet. Undefined if it can, or if its
 * `expiry` isn't loaded. */
export function signingProblem(
  ca: Queued<{ name: string }>,
  expiry: PKIExpiryEntry | undefined,
  changes: PendingChange[],
): string | undefined {
  if (ca.queued === 'new') return 'Only in the queue. Commit it first.'
  if (ca.queued === 'deleted') return 'Queued for deletion.'
  const parts = ['certificate', 'private', 'revoke'].map((part) => pkiCAPath(ca.name, part))
  if (changes.some(({ op }) => parts.some((part) => startsWith(op.path, part)))) {
    return 'It has queued changes. Commit them first.'
  }
  return expiry?.cantSign
}

export function commonNameError(input: string): string | undefined {
  // The limit counts bytes, so an umlaut counts twice.
  if (new TextEncoder().encode(input.trim()).length > 64) return 'Too long, at most 64 characters.'
}

const LABEL = '[A-Za-z0-9_]([A-Za-z0-9_-]{0,61}[A-Za-z0-9_])?'
const DNS_NAME = new RegExp(`^(\\*\\.)?${LABEL}(\\.${LABEL})*$`)

/** A DNS name, also with a wildcard in front, or an IP address. */
export function altNameError(name: string): string | undefined {
  if (!ipAddressError(name)) return
  // A number at the end is a mistyped address.
  if (name.length > 253 || !DNS_NAME.test(name) || /(^|\.)\d+$/.test(name)) {
    return 'Enter a name like vpn.example.com or an address.'
  }
}
