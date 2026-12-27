import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import EntriesField from './EntriesField'
import FormDrawer from './FormDrawer'
import TextField from './TextField'

interface Hop {
  address: string
  distance: string
}

const queued = vi.fn()

/** A field with a state of its own, like the fold of a group. */
function Mark() {
  const [marked, setMarked] = useState(false)
  return (
    <button type="button" aria-pressed={marked} onClick={() => setMarked(true)}>
      Mark
    </button>
  )
}

function Form({ initial }: { initial: Hop[] }) {
  const [hops, setHops] = useState(initial)
  return (
    <FormDrawer title="Route" dirty onSubmit={() => queued(hops)} onClose={() => {}}>
      {(submitted) => (
        <EntriesField
          legend="Next hops"
          entryName="next hop"
          entries={hops}
          onChange={setHops}
          blank={() => ({ address: '', distance: '1' })}
          error={submitted && hops.length === 0 && 'Add a next hop.'}
        >
          {(hop, update, isNew) => (
            <>
              <TextField
                label="Address"
                disabled={!isNew}
                value={hop.address}
                onChange={(address) => update({ address })}
                error={submitted && !hop.address && 'Enter an address.'}
              />
              <TextField label="Distance" value={hop.distance} onChange={(distance) => update({ distance })} />
              <Mark />
            </>
          )}
        </EntriesField>
      )}
    </FormDrawer>
  )
}

const HOPS = [
  { address: '192.0.2.1', distance: '1' },
  { address: '192.0.2.2', distance: '2' },
  { address: '192.0.2.3', distance: '3' },
]
const entry = (n: number) => within(screen.getByRole('group', { name: `next hop ${n}` }))
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))

beforeEach(() => {
  queued.mockClear()
})

describe('EntriesField', () => {
  it('adds an entry and focuses its first field', async () => {
    renderWithProviders(<Form initial={[]} />)
    expect(screen.getByText('None')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add next hop' }))
    expect(entry(1).getByRole('textbox', { name: 'Address' })).toHaveFocus()
    await userEvent.keyboard('192.0.2.9')
    await submit()
    expect(queued).toHaveBeenCalledExactlyOnceWith([{ address: '192.0.2.9', distance: '1' }])
  })

  it('adds another entry with Enter instead of submitting the form', async () => {
    renderWithProviders(<Form initial={HOPS.slice(0, 1)} />)
    await userEvent.type(entry(1).getByRole('textbox', { name: 'Distance' }), '0{Enter}')
    expect(entry(1).getByRole('textbox', { name: 'Distance' })).toHaveValue('10')
    expect(entry(2).getByRole('textbox', { name: 'Address' })).toHaveFocus()
    expect(queued).not.toHaveBeenCalled()
  })

  it('does not drop an entry that is not filled in', async () => {
    renderWithProviders(<Form initial={[]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add next hop' }))
    await submit()
    expect(entry(1).getByText('Enter an address.')).toBeInTheDocument()
    expect(queued).not.toHaveBeenCalled()
  })

  it('removes an entry and leaves the others as they are', async () => {
    renderWithProviders(<Form initial={HOPS} />)
    await userEvent.click(entry(3).getByRole('button', { name: 'Mark' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove next hop 1' }))
    expect(entry(1).getByRole('button', { name: 'Mark' })).toHaveAttribute('aria-pressed', 'false')
    expect(entry(2).getByRole('button', { name: 'Mark' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Add next hop' })).toHaveFocus()
    await submit()
    expect(queued).toHaveBeenCalledExactlyOnceWith(HOPS.slice(1))
  })

  it('tells new entries apart from existing ones', async () => {
    renderWithProviders(<Form initial={HOPS} />)
    await userEvent.click(screen.getByRole('button', { name: 'Remove next hop 2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add next hop' }))
    expect(entry(2).getByRole('textbox', { name: 'Address' })).toBeDisabled()
    expect(entry(3).getByRole('textbox', { name: 'Address' })).toBeEnabled()
  })

  it('shows the error of the whole list where the next step is', async () => {
    renderWithProviders(<Form initial={[]} />)
    await submit()
    expect(screen.getByRole('button', { name: 'Add next hop' })).toHaveAccessibleDescription('Add a next hop.')
    expect(screen.getByRole('button', { name: 'Add next hop' })).toHaveFocus()
    expect(queued).not.toHaveBeenCalled()
  })
})
