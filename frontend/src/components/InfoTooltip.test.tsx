import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import InfoTooltip from './InfoTooltip'

const text = 'Diffie-Hellman group used for key exchange strength.'

describe('InfoTooltip', () => {
  it('has the text as its accessible name and shows it on hover', async () => {
    const user = userEvent.setup()
    renderWithProviders(<InfoTooltip text={text} />)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    await user.hover(screen.getByRole('button', { name: text }))
    expect(await screen.findByRole('tooltip')).toHaveTextContent(text)
  })

  it('shows the text on keyboard focus', async () => {
    const user = userEvent.setup()
    renderWithProviders(<InfoTooltip text={text} />)
    await user.tab()
    expect(screen.getByRole('button')).toHaveFocus()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(text)
  })

  it('stays open after a tap until the next tap elsewhere', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <InfoTooltip text={text} />
        <p>Elsewhere</p>
      </>,
    )
    await user.pointer({ keys: '[TouchA]', target: screen.getByRole('button') })
    expect(await screen.findByRole('tooltip')).toHaveTextContent(text)
    await user.unhover(screen.getByRole('button'))
    expect(screen.getByRole('tooltip')).toBeInTheDocument()

    await user.pointer({ keys: '[TouchA]', target: screen.getByText('Elsewhere') })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('leaves the label to the field and does not toggle it', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <label>
        Enable <InfoTooltip text={text} />
        <input type="checkbox" />
      </label>,
    )
    expect(screen.getByLabelText(/^Enable/)).toBe(screen.getByRole('checkbox'))

    await user.click(screen.getByRole('button'))
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })
})
