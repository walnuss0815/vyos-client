import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import OptionalFieldset from './OptionalFieldset'
import TextField from './TextField'

function Form({ initial = '' }) {
  const [port, setPort] = useState(initial)
  return (
    <OptionalFieldset legend="Source" empty={port === ''}>
      <TextField label="Port" value={port} onChange={setPort} />
    </OptionalFieldset>
  )
}

it('starts folded if it is empty', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Form />)
  const toggle = screen.getByRole('button', { name: 'Source' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('textbox', { name: 'Port' })).toBeInTheDocument()

  await user.click(toggle)
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
})

it('stays open while a value is entered or cleared', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Form initial="80" />)
  expect(screen.getByRole('group', { name: 'Source' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Source' })).not.toBeInTheDocument()

  await user.clear(screen.getByRole('textbox', { name: 'Port' }))
  expect(screen.getByRole('textbox', { name: 'Port' })).toHaveFocus()
})
