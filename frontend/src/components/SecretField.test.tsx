import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Secret } from '../lib/configOps'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { server } from '../test/mocks/server'
import { enterPassword, renderWithProviders } from '../test/testUtils'
import FormDrawer from './FormDrawer'
import SecretField from './SecretField'

const PATH = ['system', 'login', 'user', 'bob', 'authentication', 'plaintext-password']
const changed = vi.fn()

function Form({ isSet = true, revealable = false, required = false }) {
  const [value, setValue] = useState<Secret>()
  return (
    <SecretField
      label="Password"
      path={PATH}
      isSet={isSet}
      revealable={revealable}
      required={required}
      value={value}
      onChange={(next) => {
        changed(next)
        setValue(next)
      }}
    />
  )
}

const input = () => screen.getByLabelText('Password')
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  changed.mockClear()
})

describe('SecretField', () => {
  it('replaces the secret, or keeps it when the text is cleared again', async () => {
    renderWithProviders(<Form />)
    expect(input()).toHaveValue('')
    expect(input()).toHaveAttribute('type', 'password')
    expect(input()).toHaveAttribute('placeholder', 'Set, leave blank to keep')
    await userEvent.type(input(), 'x')
    await userEvent.clear(input())
    expect(changed.mock.calls).toEqual([['x'], [undefined]])
  })

  it('removes the secret and takes that back', async () => {
    renderWithProviders(<Form />)
    await click('Remove Password')
    expect(changed).toHaveBeenLastCalledWith(null)
    expect(input()).toHaveAttribute('readonly')
    expect(input()).toHaveAttribute('placeholder', 'Will be removed')
    await click('Keep Password')
    expect(changed).toHaveBeenLastCalledWith(undefined)
  })

  it('offers no removal if it is required', () => {
    renderWithProviders(<Form required />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('offers nothing to remove or reveal if no secret is set', () => {
    renderWithProviders(<Form isSet={false} revealable />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('offers nothing to remove if a value is required', () => {
    renderWithProviders(<Form required />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('reveals the current value only with the password, each time', async () => {
    const reveal = vi.fn()
    server.use(
      http.post('/api/config/reveal', async ({ request }) => {
        reveal(await request.json())
        return HttpResponse.json({ value: 'hunter2' })
      }),
    )
    renderWithProviders(<Form revealable />)
    expect(reveal).not.toHaveBeenCalled()
    await click('Reveal Password')
    expect(reveal).not.toHaveBeenCalled()
    await enterPassword()
    expect(await screen.findByText('hunter2')).toBeInTheDocument()
    expect(reveal).toHaveBeenCalledExactlyOnceWith({ path: PATH, password: 'pw' })
    expect(changed).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Hide Password' })).toHaveFocus()

    await click('Hide Password')
    expect(screen.queryByText('hunter2')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await click('Reveal Password')
    expect(screen.getByLabelText('Your login password')).toHaveValue('')
    expect(screen.queryByText('hunter2')).not.toBeInTheDocument()
    expect(reveal).toHaveBeenCalledOnce()
  })

  it('shows why the value can not be revealed', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ error: 'not found' }, { status: 404 })))
    renderWithProviders(<Form revealable />)
    await click('Reveal Password')
    await enterPassword()
    expect(await screen.findByText('not found')).toBeInTheDocument()
  })

  it('forgets the value when the configuration is fetched again, not with live data', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'hunter2' })))
    const { queryClient } = renderWithProviders(<Form revealable />)
    await click('Reveal Password')
    await enterPassword()
    await screen.findByText('hunter2')
    const fetched = (...queryKey: string[]) =>
      act(() => queryClient.fetchQuery({ queryKey, queryFn: () => ({ data: {} }) }))
    await fetched('interfaces')
    await fetched('config-tree', 'vpn')
    expect(screen.getByText('hunter2')).toBeInTheDocument()
    await fetched('config-tree', PATH[0])
    expect(screen.queryByText('hunter2')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reveal Password' })).toBeInTheDocument()
  })

  // Something else on the page can load the configuration again at any time, such as a list that
  // appears a moment after the page.
  it('keeps the value when the configuration is fetched again without a change, until something can have changed it', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'hunter2' })))
    const { queryClient } = renderWithProviders(<Form revealable />)
    const key = ['config-tree', PATH[0]]
    const fetched = (data: object) => act(() => queryClient.fetchQuery({ queryKey: key, queryFn: () => ({ data }), gcTime: Infinity }))
    await fetched({ login: 1 })
    await click('Reveal Password')
    await enterPassword()
    await screen.findByText('hunter2')
    await fetched({ login: 1 })
    expect(screen.getByText('hunter2')).toBeInTheDocument()
    act(() => invalidateConfigQueries(queryClient))
    expect(screen.queryByText('hunter2')).not.toBeInTheDocument()
  })

  it('leaves the form around it alone', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'hunter2' })))
    const submitted = vi.fn()
    const closed = vi.fn()
    renderWithProviders(
      <FormDrawer title="Edit user bob" dirty={false} onSubmit={submitted} onClose={closed}>
        {() => <Form revealable />}
      </FormDrawer>,
    )
    await click('Reveal Password')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByLabelText('Your login password')).not.toBeInTheDocument()
    expect(closed).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Reveal Password' })).toHaveFocus()

    await click('Reveal Password')
    await enterPassword()
    expect(await screen.findByText('hunter2')).toBeInTheDocument()
    expect(submitted).not.toHaveBeenCalled()

    await userEvent.keyboard('{Escape}')
    expect(closed).toHaveBeenCalledOnce()
  })

  it('says that a new value is queued', () => {
    queueChanges([{ op: 'set', path: PATH, value: 'hunter2' }], { kind: 'changed', text: 'user bob' })
    renderWithProviders(<Form revealable />)
    expect(input()).toHaveAttribute('placeholder', 'New value queued, leave blank to keep')
    expect(screen.queryByRole('button', { name: 'Reveal Password' })).not.toBeInTheDocument()
  })
})
