import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../test/mocks/server'
import { usePendingChangesStore } from '../store/pendingChanges'
import KeyValuePairList from './KeyValuePairList'

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

const basePath = ['container', 'name', 'web', 'environment']
const pathLabel = 'container name web environment'

describe('KeyValuePairList', () => {
  it('renders each item as an id = value entry', () => {
    render(
      <KeyValuePairList
        items={[
          { id: 'TZ', value: 'UTC' },
          { id: 'DEBUG', value: 'false' },
        ]}
        basePath={basePath}
        pathLabel={pathLabel}
      />,
    )
    expect(screen.getByText('TZ')).toBeInTheDocument()
    expect(screen.getByText('= UTC')).toBeInTheDocument()
    expect(screen.getByText('DEBUG')).toBeInTheDocument()
  })

  it('shows a placeholder message when there are no items', () => {
    render(<KeyValuePairList items={[]} basePath={basePath} pathLabel={pathLabel} />)
    expect(screen.getByText(/none configured/i)).toBeInTheDocument()
  })

  it('queues a set op with the id as a path segment when adding an entry', async () => {
    const user = userEvent.setup()
    render(<KeyValuePairList items={[]} basePath={basePath} pathLabel={pathLabel} />)

    const [idInput, valueInput] = screen.getAllByRole('textbox')
    await user.type(idInput, 'TZ')
    await user.type(valueInput, 'UTC')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    const { changes } = usePendingChangesStore.getState()
    expect(changes).toHaveLength(1)
    expect(changes[0].op).toEqual({ op: 'set', path: [...basePath, 'TZ', 'value'], value: 'UTC' })
  })

  it('queues a delete op for the whole entry when removing it', async () => {
    const user = userEvent.setup()
    render(
      <KeyValuePairList items={[{ id: 'TZ', value: 'UTC' }]} basePath={basePath} pathLabel={pathLabel} />,
    )

    await user.click(screen.getByLabelText('Remove TZ'))

    const { changes } = usePendingChangesStore.getState()
    expect(changes).toHaveLength(1)
    expect(changes[0].op).toEqual({ op: 'delete', path: [...basePath, 'TZ'] })
  })

  it('disables Add until both an id and a value are entered', async () => {
    const user = userEvent.setup()
    render(<KeyValuePairList items={[]} basePath={basePath} pathLabel={pathLabel} />)

    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()

    const [idInput] = screen.getAllByRole('textbox')
    await user.type(idInput, 'TZ')
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('disables Add and shows a message for an id that already exists', async () => {
    const user = userEvent.setup()
    render(
      <KeyValuePairList items={[{ id: 'TZ', value: 'UTC' }]} basePath={basePath} pathLabel={pathLabel} />,
    )

    const [idInput, valueInput] = screen.getAllByRole('textbox')
    await user.type(idInput, 'TZ')
    await user.type(valueInput, 'CET')

    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
    expect(screen.getByText(/already used/i)).toBeInTheDocument()
    expect(usePendingChangesStore.getState().changes).toHaveLength(0)
  })

  describe('revealing a sensitive entry', () => {
    it('masks a value whose id looks sensitive, and reveals it on demand', async () => {
      server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'hunter2' })))
      const user = userEvent.setup()
      render(
        <KeyValuePairList
          items={[{ id: 'DB_PASSWORD', value: 'hunter2' }]}
          basePath={basePath}
          pathLabel={pathLabel}
        />,
      )

      expect(screen.getByText('= ••••••••')).toBeInTheDocument()
      expect(screen.queryByText('= hunter2')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /^reveal$/i }))
      expect(await screen.findByText('= hunter2')).toBeInTheDocument()
      expect(screen.queryByText('= ••••••••')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /^hide$/i }))
      expect(screen.getByText('= ••••••••')).toBeInTheDocument()
    })

    it('sends the item value path in the reveal request body', async () => {
      let requestBody: unknown
      server.use(
        http.post('/api/config/reveal', async ({ request }) => {
          requestBody = await request.json()
          return HttpResponse.json({ value: 'hunter2' })
        }),
      )
      const user = userEvent.setup()
      render(
        <KeyValuePairList
          items={[{ id: 'DB_PASSWORD', value: 'hunter2' }]}
          basePath={basePath}
          pathLabel={pathLabel}
        />,
      )
      await user.click(screen.getByRole('button', { name: /^reveal$/i }))

      expect(requestBody).toEqual({ path: [...basePath, 'DB_PASSWORD', 'value'] })
    })

    it('does not offer Reveal for an id that does not look sensitive', () => {
      render(
        <KeyValuePairList items={[{ id: 'TZ', value: 'UTC' }]} basePath={basePath} pathLabel={pathLabel} />,
      )
      expect(screen.queryByRole('button', { name: /^reveal$/i })).not.toBeInTheDocument()
      expect(screen.getByText('= UTC')).toBeInTheDocument()
    })
  })

  // Pages with a form around it exist: neither may submit that.
  it('does not submit the form around it', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <KeyValuePairList items={[{ id: 'TZ', value: 'UTC' }]} basePath={basePath} pathLabel={pathLabel} />
      </form>,
    )
    await userEvent.type(screen.getByPlaceholderText('name'), 'DEBUG{Enter}')
    await userEvent.type(screen.getByPlaceholderText('value'), 'false{Enter}')
    await userEvent.click(screen.getByLabelText('Remove TZ'))
    expect(usePendingChangesStore.getState().changes).toHaveLength(2)
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
