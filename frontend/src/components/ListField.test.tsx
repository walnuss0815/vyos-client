import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ipv4Error } from '../lib/fieldChecks'
import { renderWithProviders } from '../test/testUtils'
import FormDrawer from './FormDrawer'
import ListField from './ListField'

const queued = vi.fn()

function Form({ initial = [] }: { initial?: string[] }) {
  const [servers, setServers] = useState(initial)
  return (
    <FormDrawer title="DNS" dirty onSubmit={() => queued(servers)} onClose={() => {}}>
      {(submitted) => (
        <ListField
          label="Servers"
          data-autofocus
          suggestions={['192.0.2.53', '192.0.2.54']}
          value={servers}
          onChange={setServers}
          check={ipv4Error}
          error={submitted && servers.length === 0 && 'Enter a server.'}
        />
      )}
    </FormDrawer>
  )
}

const input = () => screen.getByRole('combobox', { name: 'Servers' })
const values = () => screen.queryAllByRole('button', { name: /^Remove / }).map((b) => b.getAttribute('aria-label')?.slice(7))
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))

beforeEach(() => {
  queued.mockClear()
})

describe('ListField', () => {
  it('adds a value with Enter, without submitting the form', async () => {
    renderWithProviders(<Form />)
    await userEvent.type(input(), '192.0.2.1{Enter}192.0.2.2,{Enter}{Enter}')
    expect(values()).toEqual(['192.0.2.1', '192.0.2.2'])
    expect(input()).toHaveValue('')
    expect(queued).not.toHaveBeenCalled()
  })

  it('includes what was typed but not added when the form is submitted', async () => {
    renderWithProviders(<Form initial={['192.0.2.1']} />)
    await userEvent.type(input(), ' 192.0.2.2 ')
    await submit()
    expect(queued).toHaveBeenCalledExactlyOnceWith(['192.0.2.1', '192.0.2.2'])
  })

  it('shows which value is wrong and does not submit it', async () => {
    renderWithProviders(<Form initial={['192.0.2.1']} />)
    await userEvent.type(input(), '192.0.2.300')
    await submit()
    expect(input()).toHaveAccessibleDescription(/^192\.0\.2\.300: Enter an address/)
    expect(input()).toHaveFocus()
    expect(queued).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Remove 192.0.2.300' }))
    await submit()
    expect(queued).toHaveBeenCalledExactlyOnceWith(['192.0.2.1'])
  })

  it('shows the error of the whole list', async () => {
    renderWithProviders(<Form />)
    await submit()
    expect(input()).toHaveAccessibleDescription('Enter a server.')
  })

  it('takes several values at once and ignores blanks and duplicates', async () => {
    renderWithProviders(<Form initial={['192.0.2.1']} />)
    await userEvent.click(input())
    await userEvent.paste('192.0.2.2, 192.0.2.1\r\n192.0.2.3\n')
    await userEvent.type(input(), '  ')
    await userEvent.tab()
    expect(values()).toEqual(['192.0.2.1', '192.0.2.2', '192.0.2.3'])
  })

  it('suggests values that are not in the list yet', async () => {
    renderWithProviders(<Form initial={['192.0.2.53']} />)
    await userEvent.type(input(), '192')
    await userEvent.click(screen.getByRole('option', { name: '192.0.2.54' }))
    expect(values()).toEqual(['192.0.2.53', '192.0.2.54'])
  })

  it('can remove any value with the keyboard', async () => {
    renderWithProviders(<Form initial={['192.0.2.1', '192.0.2.2']} />)
    screen.getByRole('button', { name: 'Remove 192.0.2.1' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(values()).toEqual(['192.0.2.2'])
    expect(input()).toHaveFocus()
    expect(queued).not.toHaveBeenCalled()
  })
})
