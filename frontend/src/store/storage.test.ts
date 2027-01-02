import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useConfirmWindowStore } from './confirmWindow'
import { usePendingChangesStore } from './pendingChanges'
import { useStorageStore } from './storage'
import { useThemeStore } from './theme'
import { recordCommitted, useUnsavedCommitStore } from './unsavedCommit'

const QUEUE = 'vyos-client-pending-changes'
const change = (value: string) => ({ op: { op: 'set' as const, path: ['system', 'host-name'], value }, label: '' })
const { add, clear } = usePendingChangesStore.getState()

beforeEach(() => {
  clear()
  useUnsavedCommitStore.setState({ committedChanges: [] })
  sessionStorage.clear()
  localStorage.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
  useConfirmWindowStore.setState({ window: null })
})

const fill = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
  })

it('keeps a queue that is too long in memory, and nothing older in the storage', () => {
  add(change('r1'))
  expect(sessionStorage.getItem(QUEUE)).toContain('r1')
  expect(useStorageStore.getState().failed[QUEUE]).toBeFalsy()

  const full = fill()
  expect(() => add(change('r2'))).not.toThrow()
  expect(usePendingChangesStore.getState().changes.map(({ op }) => op.value)).toEqual(['r1', 'r2'])
  expect(useStorageStore.getState().failed[QUEUE]).toBe(true)
  // A reload would bring back a queue that the user has changed since.
  expect(sessionStorage.getItem(QUEUE)).toBeNull()

  full.mockRestore()
  add(change('r3'))
  expect(sessionStorage.getItem(QUEUE)).toContain('r2')
  expect(useStorageStore.getState().failed[QUEUE]).toBe(false)
})

it('records a commit all the same, and keeps an older list of unsaved ones', () => {
  add(change('r1'))
  recordCommitted({ changes: usePendingChangesStore.getState().changes })
  add(change('r2'))
  const { changes } = usePendingChangesStore.getState()
  fill()
  expect(() => recordCommitted({ changes })).not.toThrow()
  expect(usePendingChangesStore.getState().changes).toEqual([])
  expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(2)
  expect(localStorage.getItem('vyos-client-unsaved-commit')).toContain('r1')
})

it('does not stop anything else that is stored', () => {
  fill()
  const window = { kind: 'commit' as const, endsAt: 1, changes: [], alsoSave: false, owner: null }
  expect(() => useConfirmWindowStore.getState().open(window)).not.toThrow()
  expect(useConfirmWindowStore.getState().window).toEqual(window)
  expect(() => useThemeStore.getState().setMode('dark')).not.toThrow()
})
