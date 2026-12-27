import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import Modal from './Modal'

describe('Modal', () => {
  it('renders the title, children, and footer', () => {
    renderWithProviders(
      <Modal title="Confirm action" onClose={() => {}} footer={<button>Save</button>}>
        <p>Are you sure?</p>
      </Modal>,
    )
    expect(screen.getByRole('dialog', { name: 'Confirm action' })).toBeInTheDocument()
    expect(screen.getByText('Are you sure?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it.each([
    ['the Close button', (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    [
      'a click outside',
      (user: ReturnType<typeof userEvent.setup>) => user.click(document.querySelector('.mantine-Modal-overlay')!),
    ],
  ])('closes with %s', async (_, close) => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(
      <Modal title="Confirm action" onClose={onClose}>
        <p>Body</p>
      </Modal>,
    )
    await close(user)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('does not close with a click inside', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(
      <Modal title="Confirm action" onClose={onClose}>
        <p>Body text</p>
      </Modal>,
    )
    await user.click(screen.getByText('Body text'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('keeps the focus inside and returns it to the button afterwards', async () => {
    const user = userEvent.setup()
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          {open && (
            <Modal title="Confirm action" onClose={() => setOpen(false)} footer={<button>Save</button>}>
              <input data-autofocus />
            </Modal>
          )}
        </>
      )
    }
    renderWithProviders(<Page />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus())

    await user.tab()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus()
  })
})
