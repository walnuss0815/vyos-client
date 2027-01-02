import { TextInput } from '@mantine/core'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUnqueuedInputStore } from '../store/unqueuedInput'
import { renderWithProviders } from '../test/testUtils'
import FormDrawer from './FormDrawer'
import TextField from './TextField'

const queued = vi.fn()

function NameForm({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  return (
    <FormDrawer title="Add thing" dirty={name !== ''} onSubmit={() => queued(name)} onClose={onClose}>
      {(submitted) => (
        <>
          <TextInput label="Note" />
          <TextInput
            label="Name"
            data-autofocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={submitted && !name && 'Enter a name.'}
          />
        </>
      )}
    </FormDrawer>
  )
}

function Page() {
  const [adding, setAdding] = useState(false)
  return (
    <>
      <button onClick={() => setAdding(true)}>Add</button>
      {adding && <NameForm onClose={() => setAdding(false)} />}
    </>
  )
}

async function openDrawer() {
  const user = userEvent.setup()
  renderWithProviders(<Page />)
  const trigger = screen.getByRole('button', { name: 'Add' })
  trigger.focus()
  await user.keyboard('{Enter}')
  const name = screen.getByRole('textbox', { name: 'Name' })
  await waitFor(() => expect(name).toHaveFocus())
  return { user, trigger, name }
}

const drawer = () => screen.queryByRole('dialog', { name: 'Add thing' })
const question = () => screen.queryByRole('dialog', { name: 'Discard your input?' })

beforeEach(() => {
  queued.mockClear()
})

describe('FormDrawer', () => {
  it('submits with Enter, closes and returns the focus', async () => {
    const { user, trigger } = await openDrawer()
    await user.keyboard('red{Enter}')

    expect(queued).toHaveBeenCalledExactlyOnceWith('red')
    expect(drawer()).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('shows the error at the field and focuses it instead of submitting', async () => {
    const { user, name } = await openDrawer()
    expect(screen.queryByText('Enter a name.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Queue changes' }))

    expect(name).toHaveAccessibleDescription('Enter a name.')
    expect(name).toHaveFocus()
    expect(queued).not.toHaveBeenCalled()

    await user.keyboard('red{Enter}')
    expect(queued).toHaveBeenCalledExactlyOnceWith('red')
  })

  it.each(['Escape', 'Cancel', 'Close'])('closes at once with %s if nothing was typed', async (how) => {
    const { user, trigger } = await openDrawer()
    if (how === 'Escape') await user.keyboard('{Escape}')
    else await user.click(screen.getByRole('button', { name: how }))

    expect(drawer()).not.toBeInTheDocument()
    expect(question()).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it.each(['Escape', 'Cancel', 'Close'])('asks before %s discards input', async (how) => {
    const { user, trigger, name } = await openDrawer()
    await user.keyboard('red')
    if (how === 'Escape') await user.keyboard('{Escape}')
    else await user.click(screen.getByRole('button', { name: how }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus())
    await user.keyboard('{Enter}')
    expect(question()).not.toBeInTheDocument()
    expect(name).toHaveValue('red')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(drawer()).not.toBeInTheDocument()
    expect(queued).not.toHaveBeenCalled()
    expect(trigger).toHaveFocus()
  })

  it('counts as unqueued input only while there is some', async () => {
    const hasInput = () => useUnqueuedInputStore.getState().forms.length > 0
    const { user } = await openDrawer()
    expect(hasInput()).toBe(false)
    await user.keyboard('red')
    expect(hasInput()).toBe(true)
    await user.keyboard('{Enter}')
    expect(hasInput()).toBe(false)
  })

  it('closes only the question with Escape', async () => {
    const { user, name } = await openDrawer()
    await user.keyboard('red{Escape}')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus())
    await user.keyboard('{Escape}')

    expect(question()).not.toBeInTheDocument()
    expect(name).toHaveFocus()
  })

  it.each([
    ['field', <input key="a" aria-label="Note" />, 'Note'],
    ['button that adds an entry', <button key="a">Add note</button>, 'Add note'],
  ])('without a marked field, starts on the first %s that can be changed', async (_, first, name) => {
    renderWithProviders(
      <FormDrawer title="Edit thing" dirty={false} onSubmit={queued} onClose={() => {}}>
        {() => (
          <>
            <TextField label="Name" value="red" onChange={() => {}} locked />
            <input aria-label="Type" disabled />
            {first}
          </>
        )}
      </FormDrawer>,
    )
    const wanted = screen.queryByRole('textbox', { name }) ?? screen.getByRole('button', { name })
    await waitFor(() => expect(wanted).toHaveFocus())
  })

  it.each([
    [undefined, 'yellow'],
    [true, 'red'],
  ])('with danger %s, shows its warning in %s', (danger, color) => {
    renderWithProviders(
      <FormDrawer title="Edit thing" dirty warning="You lose access." danger={danger} onSubmit={queued} onClose={() => {}}>
        {() => null}
      </FormDrawer>,
    )
    expect(screen.getByRole('alert').getAttribute('style')).toContain(`--mantine-color-${color}-`)
  })

  it('keeps the focus inside', async () => {
    const { user } = await openDrawer()
    for (let i = 0; i < 8; i++) {
      await user.tab()
      expect(drawer()).toContainElement(document.activeElement as HTMLElement)
    }
  })
})
