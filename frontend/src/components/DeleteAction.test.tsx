import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it } from 'vitest'
import type { QueuedStatus } from '../lib/queuedRows'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { renderWithProviders } from '../test/testUtils'
import DeleteAction from './DeleteAction'

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const changes = () => usePendingChangesStore.getState().changes

function show(queued?: QueuedStatus) {
  renderWithProviders(
    <DeleteAction row={{ queued }} path={['a', 'b']} target="user alice" warning="You lose access." />,
  )
}

beforeEach(() => usePendingChangesStore.setState({ changes: [] }))

it('asks first if there is a warning', async () => {
  show()
  await click('Delete user alice')
  expect(screen.getByRole('dialog', { name: 'Delete user alice?' })).toHaveTextContent('You lose access.')
  await click('Cancel')
  expect(changes()).toHaveLength(0)

  await click('Delete user alice')
  await click('Delete')
  expect(changes().map((c) => c.op)).toEqual([{ op: 'delete', path: ['a', 'b'] }])
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it.each(['new', 'deleted'] as const)("doesn't ask for a row that is %s", async (queued) => {
  show(queued)
  await userEvent.click(screen.getByRole('button'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('moves the focus to the page if the row goes with its button', async () => {
  queueChanges([{ op: 'set', path: ['a', 'b'] }], { kind: 'new', text: 'b' })
  function List() {
    const isQueued = usePendingChangesStore((s) => s.changes.length > 0)
    return (
      <main id="content" tabIndex={-1}>
        {isQueued && <DeleteAction row={{ queued: 'new' }} path={['a', 'b']} target="user alice" />}
      </main>
    )
  }
  renderWithProviders(<List />)
  screen.getByRole('button').focus()
  await userEvent.keyboard('{Enter}')
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(screen.getByRole('main')).toHaveFocus()
})
