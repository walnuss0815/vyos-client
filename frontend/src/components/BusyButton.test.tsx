import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import BusyButton from './BusyButton'
import RowAction from './RowAction'

it.each([
  ['BusyButton', (loading: boolean, onClick: () => void) => <BusyButton {...{ loading, onClick }}>Delete it</BusyButton>],
  ['RowAction', (loading: boolean, onClick: () => void) => <RowAction kind="delete" target="it" {...{ loading, onClick }} />],
])('%s keeps the focus while it is loading, and ignores clicks', async (_, show) => {
  const onClick = vi.fn()
  const { rerender } = renderWithProviders(show(false, onClick))
  const button = screen.getByRole('button', { name: 'Delete it' })
  await userEvent.click(button)
  expect(onClick).toHaveBeenCalledOnce()

  rerender(show(true, onClick))
  expect(button).toBeInTheDocument()
  expect(button).toHaveFocus()
  expect(button).toHaveAttribute('aria-disabled', 'true')
  await userEvent.keyboard('{Enter}')
  expect(onClick).toHaveBeenCalledOnce()
})

it('submits a form, but not while it is loading', async () => {
  const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
  const form = (loading: boolean) => (
    <form onSubmit={onSubmit}>
      <BusyButton type="submit" loading={loading}>
        Load
      </BusyButton>
    </form>
  )
  const { rerender } = renderWithProviders(form(false))
  await userEvent.click(screen.getByRole('button', { name: 'Load' }))
  rerender(form(true))
  await userEvent.click(screen.getByRole('button', { name: 'Load' }))
  expect(onSubmit).toHaveBeenCalledOnce()
})

it('can still be disabled', () => {
  renderWithProviders(<BusyButton disabled>Load</BusyButton>)
  expect(screen.getByRole('button', { name: 'Load' })).toBeDisabled()
})
