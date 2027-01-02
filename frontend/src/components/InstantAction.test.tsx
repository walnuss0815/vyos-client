import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import InstantAction from './InstantAction'
import RowAction from './RowAction'

function open(run: () => Promise<unknown>) {
  renderWithProviders(
    <InstantAction
      title="Delete image nginx?"
      confirmLabel="Delete"
      danger
      run={run}
      trigger={(props) => <RowAction kind="delete" target="image nginx" {...props} />}
    >
      Containers that use it can't be started again.
    </InstantAction>,
  )
  return userEvent.click(trigger())
}

const trigger = () => screen.getByRole('button', { name: 'Delete image nginx' })
const dialog = () => screen.queryByRole('dialog', { name: 'Delete image nginx?' })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

describe('InstantAction', () => {
  it('runs only after it was confirmed', async () => {
    const run = vi.fn(() => Promise.resolve())
    await open(run)
    await click('Cancel')
    expect(dialog()).not.toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()

    await userEvent.click(trigger())
    await click('Delete')
    expect(run).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(dialog()).not.toBeInTheDocument())
  })

  it('shows that it runs, also when the dialog is closed', async () => {
    let finish = () => {}
    await open(() => new Promise<void>((resolve) => (finish = resolve)))
    await click('Delete')
    // The one in the footer, not the one in the corner.
    await userEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    expect(dialog()).not.toBeInTheDocument()
    expect(trigger()).toHaveAttribute('aria-disabled', 'true')

    finish()
    await waitFor(() => expect(trigger()).not.toHaveAttribute('aria-disabled'))
  })

  it('shows the error and can be tried again', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('image is in use')).mockResolvedValueOnce(undefined)
    await open(run)
    await click('Delete')
    expect(await screen.findByText('image is in use')).toBeInTheDocument()
    await click('Delete')
    await waitFor(() => expect(dialog()).not.toBeInTheDocument())
  })
})

it('puts the focus on the field that it asks for', async () => {
  renderWithProviders(
    <InstantAction
      run={vi.fn()}
      title="Pull an image?"
      confirmLabel="Pull"
      hasField
      trigger={({ onClick }) => <button onClick={onClick}>Pull image</button>}
    >
      <input aria-label="Image" data-autofocus />
    </InstantAction>,
  )
  await click('Pull image')
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Image' })).toHaveFocus())
})
