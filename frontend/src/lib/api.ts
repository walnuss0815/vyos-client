/**
 * Thin fetch wrapper for the backend-for-frontend API.
 *
 * - Always sends credentials (session cookie).
 * - Attaches the CSRF header (read from the non-HttpOnly CSRF cookie)
 *   on every mutating request, matching the backend's double-submit
 *   CSRF check (see backend/internal/auth/middleware.go).
 * - Says which user the page shows, so that the backend refuses requests of
 *   a tab in which somebody else has signed in from another tab.
 * - Throws ApiError with the server's message on non-2xx responses, so
 *   callers can show it directly (VyOS's own commit-validation errors
 *   are meaningful to end users).
 */

import { randomHex } from './randomKeys'

const CSRF_COOKIE_NAME = 'vyos_client_csrf'
const CSRF_HEADER_NAME = 'X-CSRF-Token'
// If the connection dies, browsers send a request again by themselves. The backend runs a change only once for
// each ID, see backend/internal/api/once.go.
const REQUEST_ID_HEADER = 'Idempotency-Key'
const PAGE_USER_HEADER = 'X-Page-User'
// Each answer has the ID of the app's current start. A restart forgets the IDs of requests, so the backend refuses
// a change from before it, see backend/internal/api/app_start.go.
const APP_START_HEADER = 'X-App-Start'
let appStart: string | null = null

// Paths where a 401 means "wrong credentials" (login) or "not logged
// in yet, expected on first load" (the initial session probe) rather
// than "a previously-valid session just expired" - the global handler
// below must not fire for these, since LoginPage.tsx already handles
// login's 401 locally, and firing it for the initial checkSession()
// probe would show a bogus "session expired" message to someone who
// was never logged in. Both also ask who the user is, so they name none.
const SESSION_PATHS = ['/api/auth/login', '/api/auth/session']

let unauthorizedHandler: ((requestGeneration: number) => void) | null = null
let sessionGenerationGetter: () => number = () => 0
let pageUserGetter: () => string | null = () => null
let otherUserHandler: ((requestGeneration: number) => void) | null = null

/**
 * Registers a single global callback invoked whenever any apiRequest
 * call (aside from the exempt paths above) receives a 401 - i.e. an
 * established session has expired or been invalidated mid-use. Wired
 * up once at app startup (see store/session.ts's subscribeToUnauthorized)
 * to flip the session store to 'anonymous' with a "session expired"
 * flag, which ProtectedRoute then reactively turns into a redirect to
 * /login - see that store for why this lives here rather than in
 * TanStack Query's QueryCache/MutationCache onError: this catches
 * every call path (queries, mutations, and direct calls alike), not
 * just ones wrapped in useQuery/useMutation.
 *
 * The handler receives the "session generation" that was current when
 * the *failing request* was issued (captured by apiRequest before the
 * fetch call, via getSessionGenerationFn below) - see
 * store/session.ts's handleUnauthorized for the stale-401 race this
 * lets it detect and ignore.
 */
export function setUnauthorizedHandler(handler: ((requestGeneration: number) => void) | null): void {
  unauthorizedHandler = handler
}

/**
 * Registers a getter for the current session generation, so apiRequest
 * can capture it per-request without this module importing from
 * store/session.ts directly (which already imports from here, via
 * setUnauthorizedHandler - importing back would be circular). Mirrors
 * setUnauthorizedHandler's registration pattern.
 */
export function setSessionGenerationGetter(getter: () => number): void {
  sessionGenerationGetter = getter
}

/** Registers where to find the user that the page shows, or showed until the
 * session ended, because an action can still be running then, and what to do once
 * the backend refuses a request because somebody else has signed in. The handler
 * gets the generation like that of setUnauthorizedHandler. */
export function setPageUser(getter: () => string | null, onOtherUser: (requestGeneration: number) => void): void {
  pageUserGetter = getter
  otherUserHandler = onOtherUser
}

/** VyOS will undo a change although it failed, or can do so if it isn't
 * `certain`. */
export interface PendingUndo {
  seconds: number
  certain: boolean
}

export class ApiError extends Error {
  status: number
  undo?: PendingUndo
  /** A proxy in front of the app answered, because the app didn't, or nobody did. */
  fromProxy = false
  /** The password was right, but the user also needs a one-time code. The
   * message says if the one that was sent was wrong or already used. */
  otpRequired = false
  /** Nothing was done, because somebody else has signed in with this browser. */
  otherUser = false
  /** Nothing was done now, because the app has restarted since this was sent. It can have been done before. */
  restarted = false

  constructor(status: number, message: string, undo?: PendingUndo) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.undo = undo
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : null
}

export interface RequestOptions {
  method?: string
  body?: unknown
  query?: Record<string, string | undefined>
  signal?: AbortSignal
}

function buildUrl(path: string, query?: Record<string, string | undefined>): string {
  if (!query) return path
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, value)
  }
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}, isRetry = false): Promise<T> {
  const method = options.method ?? (options.body ? 'POST' : 'GET')
  const headers: Record<string, string> = {}
  const pageUser = SESSION_PATHS.includes(path) ? null : pageUserGetter()
  if (pageUser !== null) headers[PAGE_USER_HEADER] = encodeURIComponent(pageUser)

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = readCookie(CSRF_COOKIE_NAME)
    if (csrf) headers[CSRF_HEADER_NAME] = csrf
    headers[REQUEST_ID_HEADER] = randomHex(16)
    if (appStart) headers[APP_START_HEADER] = appStart
  }

  // Captured before the request goes out, not when its response comes
  // back - a 401 must be judged against the session that was active
  // when this request was *issued*, since a later request can easily
  // complete first and start a new session generation while this one
  // is still in flight.
  const requestGeneration = sessionGenerationGetter()
  const sentAt = Date.now()

  const response = await fetch(buildUrl(path, options.query), {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  })

  appStart = response.headers.get(APP_START_HEADER) ?? appStart

  if (response.status === 204) {
    return undefined as T
  }

  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json') ? await response.json() : undefined

  // The answer to a repeat is as old as this: part of the time to confirm a change is over.
  const age = Number(response.headers.get('age'))
  if (age > 0 && payload?.confirmSeconds) payload.confirmSeconds = Math.max(0, payload.confirmSeconds - age)
  if (age > 0 && payload?.undo) payload.undo.seconds = Math.max(0, payload.undo.seconds - age)

  // Sent after the restart, so it has never run: the page only hadn't noticed the restart. Both are durations, because
  // the clocks of router and browser can differ.
  if (payload?.restarted && !isRetry && Date.now() - sentAt < payload.restarted.secondsAgo * 1000) {
    return apiRequest(path, options, true)
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `request failed with status ${response.status}`
    if (response.status === 401 && !SESSION_PATHS.includes(path)) {
      unauthorizedHandler?.(requestGeneration)
    }
    const error = new ApiError(response.status, message, payload?.undo)
    // The app itself always sends JSON.
    error.fromProxy = payload === undefined && [502, 503, 504].includes(response.status)
    error.otpRequired = payload?.otpRequired === true
    error.otherUser = payload?.otherUser === true
    error.restarted = payload?.restarted !== undefined
    if (error.otherUser) otherUserHandler?.(requestGeneration)
    throw error
  }

  return payload as T
}

// The backend waits 25 seconds itself, and lets requests through again after 2
// minutes.
const MAX_BUSY_RETRIES = 5

/** Queries only try again if the router was still busy with a commit. Until
 * then, they keep their data and show no error. */
export function retryWhileCommitting(failures: number, error: Error): boolean {
  return error instanceof ApiError && error.status === 503 && !error.fromProxy && failures < MAX_BUSY_RETRIES
}

/** Whether VyOS refuses the command for its API, which trying again doesn't
 * change. The backend answers with this text, a proxy in between has others. */
export function isRefusedByVyOS(error: unknown): boolean {
  return error instanceof ApiError && error.status === 501 && error.message === 'refused by vyos'
}

/** What to tell the user about a failed request. */
export function requestErrorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "The app doesn't answer. Check your connection, then try again."
}

/** Whether the app didn't answer, or has restarted before it did, so nobody knows what became of the request. */
export function isLostAnswer(error: unknown): boolean {
  return !(error instanceof ApiError) || error.fromProxy || error.restarted
}

/** Whether a change that failed like this can still be active on the router:
 * the answer of the app was lost, or that of VyOS (502 and 504). */
export function canHaveWorked(error: unknown): boolean {
  return isLostAnswer(error) || (error instanceof ApiError && [502, 504].includes(error.status))
}
