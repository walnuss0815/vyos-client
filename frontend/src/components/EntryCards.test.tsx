import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { Queued } from '../lib/queuedRows'
import { renderWithProviders } from '../test/testUtils'
import EntryCards from './EntryCards'

interface List {
  name: string
  rules: number
}

const onAddRow = vi.fn()

function renderCards(entries: Queued<List>[], hideEmpty?: boolean) {
  renderWithProviders(
    <EntryCards
      entries={entries}
      name={(list) => list.name}
      kind="list"
      details={(list) => `about ${list.name}`}
      rowName="rule"
      rowCount={(list) => list.rules}
      onAddRow={onAddRow}
      hideEmpty={hideEmpty}
      table={(list) => <p>table of {list.name}</p>}
      empty="No lists yet."
      emptyAction={<button>Add list</button>}
    />,
  )
}

it('shows a card with its table for each entry', async () => {
  renderCards([
    { name: 'A', rules: 1 },
    { name: 'B', rules: 0, queued: 'changed' },
  ])
  expect(screen.getByRole('group', { name: 'list A' })).toHaveTextContent('A1 ruleabout AAdd ruletable of A')
  expect(screen.getByRole('group', { name: 'list B' })).toHaveTextContent('B0 rulesChanged')

  await userEvent.click(screen.getByRole('button', { name: 'A' }))
  expect(screen.queryByText('table of A')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'A' })).toHaveAttribute('aria-expanded', 'false')
})

it('starts folded with many rows, except for new entries', async () => {
  renderCards([
    { name: 'A', rules: 30 },
    { name: 'B', rules: 30 },
    { name: 'C', rules: 0, queued: 'new' },
  ])
  expect(screen.queryByText('table of A')).not.toBeInTheDocument()
  expect(screen.getByText('table of C')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Add rule to B' }))
  expect(onAddRow).toHaveBeenCalledWith(expect.objectContaining({ name: 'B' }))
  expect(screen.getByText('table of B')).toBeInTheDocument()
})

it('shows no table for an entry that will be deleted', () => {
  renderCards([{ name: 'A', rules: 1, queued: 'deleted' }])
  expect(screen.getByText('To be deleted')).toBeInTheDocument()
  expect(screen.queryByText('table of A')).not.toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('can leave out empty tables', () => {
  renderCards(
    [
      { name: 'A', rules: 1 },
      { name: 'B', rules: 0 },
    ],
    true,
  )
  expect(screen.getByText('table of A')).toBeInTheDocument()
  expect(screen.queryByText('table of B')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'B' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add rule to B' })).toBeInTheDocument()
})

it('says that there are no entries, and offers to add one', () => {
  renderCards([])
  expect(screen.getByText('No lists yet.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add list' })).toBeInTheDocument()
})
