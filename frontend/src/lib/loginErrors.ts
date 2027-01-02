import { ApiError } from './api'

const TOO_MANY = 'Too many failed attempts. Wait before you try again.'

// Distinct from "wrong credentials": the backend was reached, but it couldn't
// reach VyOS's own API to verify them. Telling someone their password is
// wrong when the real problem is VyOS being unreachable would send them down
// the wrong troubleshooting path.
const UNVERIFIABLE =
  "The router doesn't answer, so the password can't be checked. Try again in a moment."

/** The sentence for a refused or unverifiable password, or undefined for any
 * other error. The login page and the password dialog show the same. */
export function passwordCheckMessage(err: unknown): string | undefined {
  if (!(err instanceof ApiError)) return
  // Both can also be about commits, which have their own texts. These here are
  // those of verifyCredentials in auth_handlers.go.
  if (err.status === 429 && err.message.startsWith('too many failed login attempts')) return TOO_MANY
  if (err.status === 503 && err.message.startsWith('unable to verify credentials')) return UNVERIFIABLE
}
