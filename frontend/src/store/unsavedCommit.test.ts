import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingChange } from './pendingChanges'
import { useUnsavedCommitStore } from './unsavedCommit'

function change(overrides: Partial<PendingChange> = {}): PendingChange {
  return {
    id: 'c1',
    op: { op: 'set', path: ['system', 'host-name'], value: 'r1' },
    label: 'set host-name',
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.clear()
  useUnsavedCommitStore.setState({ committedChanges: [], owner: null })
})

describe('useUnsavedCommitStore', () => {
  it('defaults to no committed changes', () => {
    expect(useUnsavedCommitStore.getState().committedChanges).toEqual([])
  })

  it('markCommitted appends the given changes', () => {
    useUnsavedCommitStore.getState().markCommitted([change()])
    expect(useUnsavedCommitStore.getState().committedChanges).toEqual([change()])
  })

  it('markCommitted accumulates across multiple commits', () => {
    useUnsavedCommitStore.getState().markCommitted([change({ id: 'c1' })])
    useUnsavedCommitStore.getState().markCommitted([change({ id: 'c2', label: 'second commit' })])

    const { committedChanges } = useUnsavedCommitStore.getState()
    expect(committedChanges).toHaveLength(2)
    expect(committedChanges.map((c) => c.id)).toEqual(['c1', 'c2'])
  })

  it('markSaved clears committedChanges', () => {
    useUnsavedCommitStore.getState().markCommitted([change()])
    useUnsavedCommitStore.getState().markSaved()
    expect(useUnsavedCommitStore.getState().committedChanges).toEqual([])
  })

  it('persists to localStorage, not sessionStorage', () => {
    useUnsavedCommitStore.getState().markCommitted([change()])

    const raw = localStorage.getItem('vyos-client-unsaved-commit')
    expect(raw).toBeTruthy()
    expect(raw).toContain('"host-name"')
    expect(sessionStorage.getItem('vyos-client-unsaved-commit')).toBeNull()
  })

  // Regression-style guard, mirroring usePendingChangesStore's own:
  // a committed change carrying a real secret value must never reach
  // localStorage, even though it already successfully committed.
  it('never persists a sensitive value to localStorage', () => {
    useUnsavedCommitStore.getState().markCommitted([
      change({
        op: {
          op: 'set',
          path: ['system', 'login', 'user', 'admin', 'authentication', 'plaintext-password'],
          value: 'hunter2-super-secret',
        },
      }),
    ])

    const raw = localStorage.getItem('vyos-client-unsaved-commit')
    expect(raw).not.toContain('hunter2-super-secret')
    // In-memory state is untouched - only what's WRITTEN to storage is filtered.
    expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(1)
  })

  it('markCommitted keeps what another tab stored meanwhile', () => {
    localStorage.setItem(
      'vyos-client-unsaved-commit',
      JSON.stringify({ state: { committedChanges: [change({ id: 'other-tab' })] }, version: 0 }),
    )

    useUnsavedCommitStore.getState().markCommitted([change({ id: 'c1' })])

    expect(useUnsavedCommitStore.getState().committedChanges.map((c) => c.id)).toEqual(['other-tab', 'c1'])
  })

  it('markCommitted ignores what another tab stored for another user', () => {
    useUnsavedCommitStore.setState({ owner: 'alice' })
    localStorage.setItem(
      'vyos-client-unsaved-commit',
      JSON.stringify({ state: { owner: 'bob', committedChanges: [change({ id: 'bobs' })] }, version: 0 }),
    )

    useUnsavedCommitStore.getState().markCommitted([change({ id: 'c1' })])

    expect(useUnsavedCommitStore.getState().committedChanges.map((c) => c.id)).toEqual(['c1'])
  })

  it('stores the owner with the list', () => {
    useUnsavedCommitStore.getState().claim('alice', false)
    useUnsavedCommitStore.getState().markCommitted([change()])

    expect(JSON.parse(localStorage.getItem('vyos-client-unsaved-commit') ?? '').state.owner).toBe('alice')
  })

  it('markCommitted keeps in-memory secret entries that were never stored', () => {
    const secret = change({
      id: 'secret',
      op: { op: 'set', path: ['system', 'login', 'user', 'a', 'authentication', 'plaintext-password'], value: 'x' },
    })
    useUnsavedCommitStore.getState().markCommitted([secret])
    useUnsavedCommitStore.getState().markCommitted([change({ id: 'c2' })])

    expect(useUnsavedCommitStore.getState().committedChanges.map((c) => c.id)).toEqual(['secret', 'c2'])
  })
})

// Each tab has a store of its own that reads localStorage once, when it opens.
describe('claim with several tabs', () => {
  const X = change({ id: 'x' })
  const SECRET = change({
    id: 'secret',
    op: { op: 'set', path: ['system', 'login', 'user', 'a', 'authentication', 'plaintext-password'], value: 'x' },
  })
  const ids = (tab: typeof useUnsavedCommitStore) => tab.getState().committedChanges.map((c) => c.id)

  async function openTab() {
    vi.resetModules()
    return (await import('./unsavedCommit')).useUnsavedCommitStore
  }

  it('keeps what another tab committed meanwhile', async () => {
    const a = await openTab()
    a.getState().claim('alice', false)
    const b = await openTab()
    a.getState().markCommitted([X])

    b.getState().claim('alice', true)

    expect(ids(b)).toEqual(['x'])
    expect(ids(await openTab())).toEqual(['x'])
  })

  it('keeps what only this tab has, because it carries a secret', async () => {
    const a = await openTab()
    a.getState().claim('alice', false)
    const b = await openTab()
    b.getState().markCommitted([SECRET])
    a.getState().markCommitted([X])

    b.getState().claim('alice', true)

    expect(ids(b)).toEqual(['x', 'secret'])
    expect(ids(await openTab())).toEqual(['x'])
  })

  it('does not bring back what another tab saved meanwhile', async () => {
    const a = await openTab()
    a.getState().claim('alice', false)
    a.getState().markCommitted([X])
    const b = await openTab()
    a.getState().markSaved()

    b.getState().claim('alice', true)

    expect(ids(b)).toEqual([])
    expect(ids(await openTab())).toEqual([])
  })

  it('keeps what a tab committed after this one opened, if nothing was stored then', async () => {
    const a = await openTab()
    const b = await openTab()
    a.getState().claim('alice', false)
    a.getState().markCommitted([X])

    b.getState().claim('alice', false)

    expect(ids(b)).toEqual(['x'])
    expect(ids(await openTab())).toEqual(['x'])
  })

  // The list in localStorage decides by its own owner, the list in memory only
  // adds its entries with a secret, if it is the user's.
  describe.each([
    // stored, memory, tab knows the user, list afterwards
    ['none', 'null', false, []],
    ['none', 'null', true, ['mem-secret']],
    ['none', 'user', false, ['mem-secret']],
    ['none', 'user', true, ['mem-secret']],
    ['none', 'other', false, []],
    ['none', 'other', true, []],
    ['unowned', 'null', false, []],
    ['unowned', 'null', true, ['stored', 'mem-secret']],
    ['unowned', 'user', false, ['mem-secret']],
    ['unowned', 'user', true, ['stored', 'mem-secret']],
    ['unowned', 'other', false, []],
    ['unowned', 'other', true, ['stored']],
    ['user', 'null', false, ['stored']],
    ['user', 'null', true, ['stored', 'mem-secret']],
    ['user', 'user', false, ['stored', 'mem-secret']],
    ['user', 'user', true, ['stored', 'mem-secret']],
    ['user', 'other', false, ['stored']],
    ['user', 'other', true, ['stored']],
    ['other', 'null', false, []],
    ['other', 'null', true, ['mem-secret']],
    ['other', 'user', false, ['mem-secret']],
    ['other', 'user', true, ['mem-secret']],
    ['other', 'other', false, []],
    ['other', 'other', true, []],
  ] as const)('with a list stored for %s and a memory of %s', (stored, memory, knows, expected) => {
    it(`gives ${JSON.stringify(expected)} to alice when the tab ${knows ? 'knows' : "doesn't know"} her`, async () => {
      const tab = await openTab()
      const owners = { null: null, user: 'alice', other: 'bob' }
      tab.setState({
        owner: owners[memory],
        committedChanges: [change({ id: 'mem' }), { ...SECRET, id: 'mem-secret' }],
      })
      if (stored === 'none') localStorage.clear()
      else {
        const owner = { unowned: undefined, user: 'alice', other: 'bob' }[stored]
        localStorage.setItem(
          'vyos-client-unsaved-commit',
          JSON.stringify({ state: { owner, committedChanges: [change({ id: 'stored' })] }, version: 0 }),
        )
      }

      tab.getState().claim('alice', knows)

      expect(ids(tab)).toEqual(expected)
      expect(tab.getState().owner).toBe('alice')
      // What the next tab reads, without the entries with a secret.
      expect(ids(await openTab())).toEqual(expected.filter((id) => id !== 'mem-secret'))
    })
  })

  it('commits on top of the list that it got from another tab, with the owner of the user', async () => {
    const a = await openTab()
    const b = await openTab()
    a.getState().claim('alice', false)
    a.getState().markCommitted([X])
    b.getState().claim('alice', false)

    b.getState().markCommitted([change({ id: 'y' })])

    expect(ids(b)).toEqual(['x', 'y'])
    const next = await openTab()
    expect(ids(next)).toEqual(['x', 'y'])
    expect(next.getState().owner).toBe('alice')
  })

  it('still drops the list of another user', async () => {
    const a = await openTab()
    a.getState().claim('alice', false)
    a.getState().markCommitted([X])
    const b = await openTab()

    b.getState().claim('bob', true)

    expect(ids(b)).toEqual([])
    expect(ids(await openTab())).toEqual([])
  })
})
