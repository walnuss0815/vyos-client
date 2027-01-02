import { act, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ConfigOp } from '../lib/vyosApi'
import { useConfirmWindowStore, type ConfirmWindow } from '../store/confirmWindow'
import { usePendingChangesStore, type PendingChange } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import { useUndoNotice } from './useUndoNotice'

const REBOOT = /the router reboots and all unsaved/
const RELOAD = /restores the previous configuration without a reboot/
const UNKNOWN = /by default with a reboot/

const ACTION = ['system', 'config-management', 'commit-confirm', 'action']
const change = (op: ConfigOp): PendingChange => ({ id: JSON.stringify(op), op, label: '' })
const toReload = change({ op: 'set', path: ACTION, value: 'reload' })
const toReboot = change({ op: 'set', path: ACTION, value: 'reboot' })
const toDefault = change({ op: 'delete', path: ['system', 'config-management'] })
const other = change({ op: 'set', path: ['system', 'host-name'], value: 'r1' })

function Notice({ kind }: { kind?: ConfirmWindow['kind'] }) {
  return <p role="status">{useUndoNotice(kind)?.short}</p>
}

function show(action: string | null, kind?: ConfirmWindow['kind']) {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: action })))
  renderWithProviders(<Notice kind={kind} />)
}
const expectNotice = (text: RegExp) => waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
})

it.each([
  { action: null, queue: [toReload], text: RELOAD },
  { action: 'reload', queue: [toReboot], text: REBOOT },
  { action: 'reload', queue: [toDefault], text: REBOOT },
  { action: 'reload', queue: [other], text: RELOAD },
])('goes by the value after the commit: $action and $queue.0.id', async ({ action, queue, text }) => {
  usePendingChangesStore.setState({ changes: queue })
  show(action)
  await expectNotice(text)
})

it('ignores what is queued while the last commit waits for its confirmation', async () => {
  usePendingChangesStore.setState({ changes: [toReload, toReboot] })
  useConfirmWindowStore.setState({
    window: { kind: 'commit', endsAt: Date.now() + 60_000, changes: [toReload], alsoSave: false, owner: null },
  })
  show(null)
  await expectNotice(RELOAD)
})

it.each(['import', 'restore'] as const)("doesn't promise anything for an %s, whose file can change it", async (kind) => {
  show('reload', kind)
  await expectNotice(UNKNOWN)
})

it('ignores the queue for a rollback, but not an unsaved commit', async () => {
  usePendingChangesStore.setState({ changes: [toReboot] })
  show('reload', 'rollback')
  await expectNotice(RELOAD)
  useUnsavedCommitStore.setState({ committedChanges: [toReload] })
  await expectNotice(UNKNOWN)
})

describe('while the change that waits for its confirmation has cut off the browser', () => {
  const openWindow = (kind: ConfirmWindow['kind'], changes: PendingChange[] = []) => {
    server.use(http.get('/api/config/tree', () => new Promise<never>(() => {})))
    act(() =>
      useConfirmWindowStore.setState({
        window: { kind, endsAt: Date.now() + 60_000, changes, alsoSave: false, owner: null },
      }),
    )
  }

  it.each([
    { action: 'reload', changes: [other], text: RELOAD },
    { action: 'reload', changes: [toReboot], text: REBOOT },
  ])('goes on with what was known before: $changes.0.id', async ({ action, changes, text }) => {
    usePendingChangesStore.setState({ changes })
    show(action)
    await expectNotice(text)
    openWindow('commit', changes)
    expect(screen.getByRole('status')).toHaveTextContent(text)
  })

  it("doesn't promise anything for an import", async () => {
    show('reload')
    await expectNotice(RELOAD)
    openWindow('import')
    expect(screen.getByRole('status')).toHaveTextContent(UNKNOWN)
  })

  it('has the general text after a reload of the page', () => {
    openWindow('commit')
    renderWithProviders(<Notice />)
    expect(screen.getByRole('status')).toHaveTextContent(UNKNOWN)
  })
})
