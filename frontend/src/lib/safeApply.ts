// Matches the confirmSeconds bounds enforced server-side in
// handleCommit/handleImportConfig (backend/internal/api/config_handlers.go).
export const MIN_CONFIRM_SECONDS = 10
export const MAX_CONFIRM_SECONDS = 600
export const DEFAULT_CONFIRM_SECONDS = 90

// VyOS can take this long after the window ended to undo the change. The
// longest measured was 44 seconds, after a change of `service https`.
export const UNDO_SECONDS = 60

/** What to say if no answer comes to a change that was sent at `sentAt` with Safe apply. `state` is
 * `waiting` while it can still come, `lost` after that, and `failed` once the browser has given up. */
export function lostAnswerText(sentAt: number, confirmSeconds: number, state: 'waiting' | 'lost' | 'failed'): string {
  // VyOS counts whole minutes.
  const undoneAt = sentAt + (Math.ceil(confirmSeconds / 60) * 60 + UNDO_SECONDS) * 1000
  const at = new Date(undoneAt).toLocaleTimeString([], { timeStyle: 'short' })
  const lost = {
    waiting: 'There is no answer yet.',
    lost: 'There is no answer, so the connection to the app is probably lost.',
    failed: 'The connection to the app was lost.',
  }[state]
  return Date.now() < undoneAt
    ? `${lost} The change may be active. If it is, VyOS undoes it at about ${at}.`
    : `${lost} The change may have been active. If it was, VyOS has undone it at about ${at}.`
}

/** The same for the click that keeps a change, or stops the timer of one that failed. */
export const CONFIRM_WAITING_TEXT =
  'There is no answer yet. If this change has cut off the connection to the app, VyOS undoes it when the time is up.'
export const CONFIRM_LOST_TEXT =
  'The connection to the app is lost. Unless your click has still arrived, VyOS undoes the change when the time is up.'

export function clampConfirmSeconds(seconds: number): number {
  return Math.min(MAX_CONFIRM_SECONDS, Math.max(MIN_CONFIRM_SECONDS, Math.round(seconds)))
}
