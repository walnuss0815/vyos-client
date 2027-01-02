import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../lib/api'
import { server } from '../test/mocks/server'
import { useCommitMessagesStore } from './commitMessages'
import { useConfirmWindowStore } from './confirmWindow'
import { useLiveChartsStore } from './liveCharts'
import { usePendingChangesStore } from './pendingChanges'
import { useSessionStore } from './session'
import { useUnsavedCommitStore } from './unsavedCommit'

beforeEach(() => {
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [] })
  useSessionStore.setState({ user: null, lastUser: null, status: 'unknown', sessionExpired: false, otherUser: false, generation: 0 })
})

describe('useSessionStore', () => {
  it('logs in and marks the session authenticated', async () => {
    await useSessionStore.getState().login('admin', 'correct-password')
    expect(useSessionStore.getState().status).toBe('authenticated')
    expect(useSessionStore.getState().user).toBe('admin')
  })

  // Regression test: pending, uncommitted changes (which may contain
  // raw secret values typed into a form but never committed) used to
  // survive logout indefinitely in sessionStorage, because logout()
  // only reset session state and never touched the pending-changes
  // store. On a shared/kiosk browser, or if a different administrator
  // logs in on the same tab afterward, that left plaintext values
  // readable across the logout boundary.
  it('clears pending changes on logout', async () => {
    usePendingChangesStore.getState().add({
      op: { op: 'set', path: ['system', 'host-name'], value: 'r1' },
      label: 'set host-name',
    })
    expect(usePendingChangesStore.getState().changes).toHaveLength(1)

    await useSessionStore.getState().logout()

    expect(usePendingChangesStore.getState().changes).toHaveLength(0)
    expect(useSessionStore.getState().status).toBe('anonymous')
  })

  it('only blocks further commits after a logout while a confirm window is open', async () => {
    const change = { id: 'c1', op: { op: 'set' as const, path: ['system', 'host-name'], value: 'r1' }, label: '' }
    useConfirmWindowStore
      .getState()
      .open({ kind: 'commit', endsAt: Date.now() + 60_000, changes: [change], alsoSave: false, owner: null })

    await useSessionStore.getState().logout()

    expect(useConfirmWindowStore.getState().window).toMatchObject({ abandoned: true, changes: [] })
    expect(sessionStorage.getItem('vyos-client-confirm-window')).not.toContain('commit')
    useConfirmWindowStore.getState().close()
  })

  it('clears recorded throughput on logout', async () => {
    useLiveChartsStore.setState({ throughput: { eth0: [{ t: 1, rxBps: 1, txBps: 1 }] } })

    await useSessionStore.getState().logout()

    expect(useLiveChartsStore.getState().throughput).toEqual({})
  })

  it('shows messages of VyOS only to the user who made the commit', async () => {
    const { add } = useCommitMessagesStore.getState()
    const messages = () => useCommitMessagesStore.getState().messages
    await useSessionStore.getState().login('admin', 'correct-password')
    add('a')
    useSessionStore.getState().handleUnauthorized(useSessionStore.getState().generation)
    await useSessionStore.getState().login('admin', 'correct-password')
    expect(messages()).toEqual(['a'])

    await useSessionStore.getState().logout()
    expect(messages()).toEqual([])
  })

  describe('last user across a page reload', () => {
    // After a reload the in-memory lastUser is null again; only
    // sessionStorage (like the pending-changes cart) survives.
    it('clears pending changes when a different user logs in after a reload', async () => {
      sessionStorage.setItem('vyos-client-last-user', 'alice')
      usePendingChangesStore.getState().add({ op: { op: 'set', path: ['a'], value: '1' }, label: 'a' })
      server.use(http.post('/api/auth/login', () => HttpResponse.json({ user: 'bob' })))

      await useSessionStore.getState().login('bob', 'pw')

      expect(usePendingChangesStore.getState().changes).toHaveLength(0)
    })

    it.each([
      ['admin', undefined],
      ['bob', true],
    ])('leaves the confirm window of admin to %s as abandoned: %s', async (user, abandoned) => {
      sessionStorage.setItem('vyos-client-last-user', 'admin')
      useConfirmWindowStore
        .getState()
        .open({ kind: 'commit', endsAt: Date.now() + 60_000, changes: [], alsoSave: false, owner: null })
      server.use(http.get('/api/auth/session', () => HttpResponse.json({ user })))

      await useSessionStore.getState().checkSession()

      expect(useConfirmWindowStore.getState().window?.abandoned).toBe(abandoned)
      useConfirmWindowStore.getState().close()
    })

    it('keeps pending changes when the same user logs in after a reload', async () => {
      sessionStorage.setItem('vyos-client-last-user', 'admin')
      usePendingChangesStore.getState().add({ op: { op: 'set', path: ['a'], value: '1' }, label: 'a' })

      await useSessionStore.getState().login('admin', 'correct-password')

      expect(usePendingChangesStore.getState().changes).toHaveLength(1)
    })

    it('asks before it clears pending changes when a reload finds a different user already signed in', async () => {
      sessionStorage.setItem('vyos-client-last-user', 'alice')
      usePendingChangesStore.getState().add({ op: { op: 'set', path: ['a'], value: '1' }, label: 'a' })
      server.use(http.get('/api/auth/session', () => HttpResponse.json({ user: 'bob' })))

      // StrictMode asks twice.
      await useSessionStore.getState().checkSession()
      await useSessionStore.getState().checkSession()

      expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', lastUser: 'alice', otherUser: true })
      expect(usePendingChangesStore.getState().changes).toHaveLength(1)
      expect(sessionStorage.getItem('vyos-client-last-user')).toBe('alice')

      await useSessionStore.getState().checkSession(true)

      expect(useSessionStore.getState()).toMatchObject({ status: 'authenticated', user: 'bob', otherUser: false })
      expect(usePendingChangesStore.getState().changes).toHaveLength(0)
      expect(sessionStorage.getItem('vyos-client-last-user')).toBe('bob')
    })

    it('stores the user on login and removes it on logout', async () => {
      await useSessionStore.getState().login('admin', 'correct-password')
      expect(sessionStorage.getItem('vyos-client-last-user')).toBe('admin')

      await useSessionStore.getState().logout()
      expect(sessionStorage.getItem('vyos-client-last-user')).toBeNull()
    })
  })

  // The list is in localStorage, shared by all tabs, while the session of a tab ends.
  describe('committed-but-unsaved changes in a new tab', () => {
    const CHANGE = { id: 'c1', op: { op: 'set' as const, path: ['system', 'host-name'], value: 'r1' }, label: 'x' }
    const ids = () => useUnsavedCommitStore.getState().committedChanges.map((c) => c.id)

    it.each([
      ['another user', 'alice', undefined, []],
      ['the same user', 'admin', undefined, ['c1']],
      ['a list without owner, in a tab of another user', null, 'alice', []],
      ['a list without owner, in a new tab', null, undefined, []],
      ['a list without owner, in a tab that knows the user', null, 'admin', ['c1']],
    ])('after login shows %s the right list', async (_, owner, tabUser, expected) => {
      useUnsavedCommitStore.setState({ owner, committedChanges: [CHANGE] })
      if (tabUser) sessionStorage.setItem('vyos-client-last-user', tabUser)

      await useSessionStore.getState().login('admin', 'correct-password')

      expect(ids()).toEqual(expected)
      expect(useUnsavedCommitStore.getState().owner).toBe('admin')
    })

    // Each tab has its own modules and its own sessionStorage, but one localStorage.
    async function openTab() {
      vi.resetModules()
      const [{ useSessionStore }, { useUnsavedCommitStore }] = await Promise.all([
        import('./session'),
        import('./unsavedCommit'),
      ])
      const signIn = async (user: string) => {
        // The tabs of the test share one sessionStorage: a tab that remembers its user has it in memory.
        sessionStorage.clear()
        server.use(http.post('/api/auth/login', () => HttpResponse.json({ user })))
        await useSessionStore.getState().login(user, 'pw')
      }
      return {
        signIn,
        signOut: useSessionStore.getState().logout,
        committed: useUnsavedCommitStore.getState().markCommitted,
        list: () => useUnsavedCommitStore.getState().committedChanges.map((c) => c.id),
      }
    }

    it('keeps a list that another tab committed, when a tab that still shows the login page signs in', async () => {
      localStorage.clear()
      const a = await openTab()
      const b = await openTab()
      await a.signIn('alice')
      a.committed([CHANGE])

      await b.signIn('alice')

      expect(b.list()).toEqual(['c1'])
      expect((await openTab()).list()).toEqual(['c1'])
    })

    it('keeps it too when the session of someone else expired in this tab', async () => {
      localStorage.clear()
      const a = await openTab()
      const b = await openTab()
      await b.signIn('bob')
      await a.signIn('alice')
      a.committed([CHANGE])

      await b.signIn('alice')

      expect(b.list()).toEqual(['c1'])
      expect((await openTab()).list()).toEqual(['c1'])
    })

    it('keeps the list of someone else when they have signed in since and this tab signs out', async () => {
      localStorage.clear()
      const a = await openTab()
      await a.signIn('alice')
      a.committed([{ ...CHANGE, id: 'a1' }])
      const b = await openTab()
      await b.signIn('bob')
      b.committed([CHANGE])
      server.use(
        http.post('/api/auth/logout', () => HttpResponse.json({ error: 'x', otherUser: true }, { status: 409 })),
      )

      await a.signOut().catch(() => {})

      expect(a.list()).toEqual([])
      const reloaded = await openTab()
      expect(reloaded.list()).toEqual(['c1'])
      await reloaded.signIn('bob')
      expect(reloaded.list()).toEqual(['c1'])
    })

    it('does the same when a reload finds the user signed in', async () => {
      useUnsavedCommitStore.setState({ owner: 'alice', committedChanges: [CHANGE] })
      server.use(http.get('/api/auth/session', () => HttpResponse.json({ user: 'admin' })))

      await useSessionStore.getState().checkSession()

      expect(ids()).toEqual([])
    })
  })

  it('clears committed-but-unsaved changes on logout', async () => {
    useUnsavedCommitStore.setState({
      committedChanges: [{ id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'x' }],
    })

    await useSessionStore.getState().logout()

    expect(useUnsavedCommitStore.getState().committedChanges).toEqual([])
  })

  it('does not flag sessionExpired on an ordinary logout', async () => {
    useSessionStore.setState({ user: 'admin', status: 'authenticated' })
    await useSessionStore.getState().logout()
    expect(useSessionStore.getState().sessionExpired).toBe(false)
  })

  describe('handleUnauthorized', () => {
    it('flags sessionExpired and keeps pending changes when a previously-authenticated session expires', () => {
      useSessionStore.setState({ user: 'admin', status: 'authenticated', generation: 0 })
      usePendingChangesStore.getState().add({
        op: { op: 'set', path: ['system', 'host-name'], value: 'r1' },
        label: 'set host-name',
      })

      useSessionStore.getState().handleUnauthorized(0)

      expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', user: null, sessionExpired: true })
      expect(usePendingChangesStore.getState().changes).toHaveLength(1)
    })

    it('still flags sessionExpired when several requests fail at once', () => {
      useSessionStore.setState({ user: 'admin', status: 'authenticated', generation: 0 })
      useSessionStore.getState().handleUnauthorized(0)
      useSessionStore.getState().handleUnauthorized(0)
      expect(useSessionStore.getState().sessionExpired).toBe(true)
    })

    it('keeps pending changes when the same user logs back in after expiry', async () => {
      await useSessionStore.getState().login('admin', 'correct-password')
      usePendingChangesStore.getState().add({ op: { op: 'set', path: ['a'], value: '1' }, label: 'a' })
      useSessionStore.getState().handleUnauthorized(useSessionStore.getState().generation)

      await useSessionStore.getState().login('admin', 'correct-password')

      expect(usePendingChangesStore.getState().changes).toHaveLength(1)
    })

    it('clears pending changes when a different user logs in after expiry', async () => {
      await useSessionStore.getState().login('admin', 'correct-password')
      usePendingChangesStore.getState().add({ op: { op: 'set', path: ['a'], value: '1' }, label: 'a' })
      useSessionStore.getState().handleUnauthorized(useSessionStore.getState().generation)
      server.use(http.post('/api/auth/login', () => HttpResponse.json({ user: 'bob' })))

      await useSessionStore.getState().login('bob', 'pw')

      expect(usePendingChangesStore.getState().changes).toHaveLength(0)
    })

    it('does not flag sessionExpired when called from an already-anonymous/unknown state (first-load probe)', () => {
      useSessionStore.setState({ user: null, status: 'unknown', generation: 0 })
      useSessionStore.getState().handleUnauthorized(0)
      expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', sessionExpired: false })
    })

    it('is cleared by a subsequent successful login', async () => {
      useSessionStore.setState({ user: 'admin', status: 'authenticated', generation: 0 })
      useSessionStore.getState().handleUnauthorized(0)
      expect(useSessionStore.getState().sessionExpired).toBe(true)

      await useSessionStore.getState().login('admin', 'correct-password')
      expect(useSessionStore.getState().sessionExpired).toBe(false)
    })

    // Regression test for a real race: request A is issued while
    // generation 0 is active; its session expires, but before A's
    // (slow) 401 response comes back, the user has already logged
    // back in from a different, faster-failing request's "session
    // expired" prompt - starting a new generation. If A's now-stale
    // 401 were still acted on unconditionally, it would flip that
    // genuinely fresh, valid session straight back to anonymous.
    it('ignores a 401 tagged with an older generation than the one currently active', async () => {
      useSessionStore.setState({ user: 'admin', status: 'authenticated', generation: 0 })
      const staleRequestGeneration = useSessionStore.getState().generation

      // The user has since successfully logged back in, starting a
      // new generation - simulating that happening *before* request
      // A's stale 401 is handled.
      await useSessionStore.getState().login('admin', 'correct-password')
      expect(useSessionStore.getState().generation).toBeGreaterThan(staleRequestGeneration)

      useSessionStore.getState().handleUnauthorized(staleRequestGeneration)

      expect(useSessionStore.getState()).toMatchObject({
        status: 'authenticated',
        user: 'admin',
        sessionExpired: false,
      })
    })

    it('still acts on a 401 tagged with the currently active generation', () => {
      useSessionStore.setState({ user: 'admin', status: 'authenticated', generation: 3 })
      useSessionStore.getState().handleUnauthorized(3)
      expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', user: null, sessionExpired: true })
    })
  })

  describe('when somebody else signs in in another tab', () => {
    const refuse = () => HttpResponse.json({ error: 'Load the page again.', otherUser: true }, { status: 409 })

    it('tells the backend with each request which user the page shows', async () => {
      const users: (string | null)[] = []
      const record = ({ request }: { request: Request }) => {
        users.push(request.headers.get('X-Page-User'))
        return HttpResponse.json({})
      }
      server.use(http.get('/api/config/tree', record), http.post('/api/config/save', record))

      await apiRequest('/api/config/tree')
      useSessionStore.setState({ user: 'bob ö', lastUser: 'bob ö', status: 'authenticated' })
      await apiRequest('/api/config/tree')
      await apiRequest('/api/config/save', { method: 'POST' })

      expect(users).toEqual([null, 'bob%20%C3%B6', 'bob%20%C3%B6'])
    })

    it('stops this tab and keeps its queue', async () => {
      await useSessionStore.getState().login('admin', 'correct-password')
      usePendingChangesStore.getState().add({ op: { op: 'set', path: ['a'], value: '1' }, label: 'a' })
      server.use(http.post('/api/config/save', refuse))

      await expect(apiRequest('/api/config/save', { method: 'POST' })).rejects.toMatchObject({ status: 409, otherUser: true })

      expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', user: null, lastUser: 'admin', otherUser: true })
      expect(usePendingChangesStore.getState().changes).toHaveLength(1)
    })

    it('ignores the answer to a request from before this tab signed in again', async () => {
      await useSessionStore.getState().login('admin', 'correct-password')
      server.use(
        http.get('/api/config/tree', async () => {
          await useSessionStore.getState().login('admin', 'correct-password')
          return refuse()
        }),
      )

      await expect(apiRequest('/api/config/tree')).rejects.toThrow()

      expect(useSessionStore.getState()).toMatchObject({ status: 'authenticated', otherUser: false })
    })
  })

  it('bumps the session generation on a successful checkSession, not just login', async () => {
    const before = useSessionStore.getState().generation
    await useSessionStore.getState().checkSession()
    expect(useSessionStore.getState().generation).toBeGreaterThan(before)
  })

  it('is wired up to receive 401s from any apiRequest call, not just useSessionStore methods', async () => {
    useSessionStore.setState({ user: 'admin', status: 'authenticated' })
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'not authenticated' }, { status: 401 })))

    await expect(apiRequest('/api/config/tree')).rejects.toThrow()

    expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', sessionExpired: true })
  })
})
