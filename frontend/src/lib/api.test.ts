import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { ApiError, apiRequest, canHaveWorked, isLostAnswer, retryWhileCommitting, setUnauthorizedHandler } from './api'

describe('apiRequest', () => {
  afterEach(() => {
    document.cookie = 'vyos_client_csrf=; Max-Age=0; path=/'
  })

  it('sends the CSRF header from the cookie on mutating requests', async () => {
    document.cookie = 'vyos_client_csrf=my-csrf-token; path=/'

    let receivedHeader: string | null = null
    server.use(
      http.post('/api/config/commit', ({ request }) => {
        receivedHeader = request.headers.get('X-CSRF-Token')
        return HttpResponse.json({ pendingConfirm: false })
      }),
    )

    await apiRequest('/api/config/commit', { body: { ops: [] } })
    expect(receivedHeader).toBe('my-csrf-token')
  })

  it('gives each change an ID of its own, so that the backend knows a repeat of the browser', async () => {
    const ids: (string | null)[] = []
    const record = ({ request }: { request: Request }) => {
      ids.push(request.headers.get('Idempotency-Key'))
      return HttpResponse.json({})
    }
    server.use(http.post('/api/config/commit', record), http.get('/api/config/tree', record))
    await apiRequest('/api/config/commit', { body: { ops: [] } })
    await apiRequest('/api/config/commit', { body: { ops: [] } })
    await apiRequest('/api/config/tree')
    expect(ids[0]).toMatch(/^[0-9a-f]{32}$/)
    expect(ids[1]).toMatch(/^[0-9a-f]{32}$/)
    expect(ids[1]).not.toBe(ids[0])
    expect(ids[2]).toBeNull()
  })

  it('counts the time that an answer has waited for the repeat of a request', async () => {
    const answer = (body: object, status: number) =>
      server.use(http.post('/api/config/commit', () => HttpResponse.json(body, { status, headers: { Age: '50' } })))
    answer({ pendingConfirm: true, confirmSeconds: 60 }, 200)
    await expect(apiRequest('/api/config/commit', { body: {} })).resolves.toEqual({ pendingConfirm: true, confirmSeconds: 10 })
    answer({ error: 'x', undo: { seconds: 30, certain: true } }, 422)
    await expect(apiRequest('/api/config/commit', { body: {} })).rejects.toMatchObject({ undo: { seconds: 0, certain: true } })
  })

  it('does not send a CSRF header on GET requests', async () => {
    let sawHeader = false
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        sawHeader = request.headers.has('X-CSRF-Token')
        return HttpResponse.json({ data: null })
      }),
    )

    await apiRequest('/api/config/tree')
    expect(sawHeader).toBe(false)
  })

  it('throws ApiError with the server message on failure', async () => {
    server.use(
      http.post('/api/auth/login', () => HttpResponse.json({ error: 'invalid credentials' }, { status: 401 })),
    )

    await expect(apiRequest('/api/auth/login', { body: {} })).rejects.toMatchObject({
      status: 401,
      message: 'invalid credentials',
    } satisfies Partial<ApiError>)
  })

  it('returns undefined for 204 No Content responses', async () => {
    server.use(http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })))
    const result = await apiRequest('/api/auth/logout', { method: 'POST' })
    expect(result).toBeUndefined()
  })
})

describe('a restart of the app', () => {
  /** Answers a commit like the backend in `start`, which began `age` seconds ago. */
  function restartInto(start: string, age: number) {
    const sent: (string | null)[] = []
    server.use(
      http.post('/api/config/commit', ({ request }) => {
        sent.push(request.headers.get('X-App-Start'))
        const headers = { 'X-App-Start': start }
        return sent.at(-1) === start
          ? HttpResponse.json({ pendingConfirm: false }, { headers })
          : HttpResponse.json({ error: 'The app has restarted', restarted: { secondsAgo: age } }, { status: 409, headers })
      }),
    )
    return sent
  }
  const commit = () => apiRequest('/api/config/commit', { body: { ops: [] } })

  beforeEach(async () => {
    server.use(http.get('/api/auth/session', () => HttpResponse.json({ user: 'admin' }, { headers: { 'X-App-Start': 'first' } })))
    await apiRequest('/api/auth/session')
  })

  it('sends with each change the start that the last answer came from', async () => {
    const sent = restartInto('second', 60)
    server.use(http.get('/api/interfaces', () => HttpResponse.json({}, { headers: { 'X-App-Start': 'second' } })))
    await apiRequest('/api/interfaces')
    await commit()
    expect(sent).toEqual(['second'])
  })

  it('sends a change again that it made after a restart it had not noticed', async () => {
    const sent = restartInto('second', 60)
    await expect(commit()).resolves.toEqual({ pendingConfirm: false })
    expect(sent).toEqual(['first', 'second'])
  })

  it('never repeats a change from before the restart, which can have been active', async () => {
    const sent = restartInto('second', 0)
    const error = await commit().catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 409, message: 'The app has restarted' })
    expect([isLostAnswer(error), canHaveWorked(error)]).toEqual([true, true])
    expect(sent).toEqual(['first'])
    await expect(commit()).resolves.toEqual({ pendingConfirm: false })
  })
})

describe('apiRequest unauthorized handler', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
  })

  it('invokes the registered handler on a 401 from a normal endpoint', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'not authenticated' }, { status: 401 })))
    let called = false
    setUnauthorizedHandler(() => {
      called = true
    })

    await expect(apiRequest('/api/config/tree')).rejects.toBeInstanceOf(ApiError)
    expect(called).toBe(true)
  })

  it('does not invoke the handler for a 401 from /api/auth/login', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.json({ error: 'invalid credentials' }, { status: 401 })))
    let called = false
    setUnauthorizedHandler(() => {
      called = true
    })

    await expect(apiRequest('/api/auth/login', { body: {} })).rejects.toBeInstanceOf(ApiError)
    expect(called).toBe(false)
  })

  it('does not invoke the handler for a 401 from the initial session probe', async () => {
    server.use(http.get('/api/auth/session', () => HttpResponse.json({ error: 'not authenticated' }, { status: 401 })))
    let called = false
    setUnauthorizedHandler(() => {
      called = true
    })

    await expect(apiRequest('/api/auth/session')).rejects.toBeInstanceOf(ApiError)
    expect(called).toBe(false)
  })

  it('does not invoke the handler for non-401 errors', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'boom' }, { status: 500 })))
    let called = false
    setUnauthorizedHandler(() => {
      called = true
    })

    await expect(apiRequest('/api/config/tree')).rejects.toBeInstanceOf(ApiError)
    expect(called).toBe(false)
  })
})

it('only repeats queries while the router is busy with a commit', () => {
  const busy = new ApiError(503, 'VyOS is still applying a change.')
  expect([0, 4, 5].map((failures) => retryWhileCommitting(failures, busy))).toEqual([true, true, false])
  const fromProxy = Object.assign(new ApiError(503, 'x'), { fromProxy: true })
  for (const error of [fromProxy, new ApiError(502, 'x'), new TypeError('x')]) {
    expect(retryWhileCommitting(0, error)).toBe(false)
  }
})
