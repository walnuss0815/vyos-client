import { cleanup, act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { useContainerImageUpdateChecksStore } from '../../store/containerImageUpdateChecks'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ContainersPage from './ContainersPage'

const CONTAINER = {
  name: {
    web: {
      image: 'nginx:1.25',
      description: 'Web server',
      network: { lan: {} },
      port: { http: { source: '8080', destination: '80' } },
    },
    db: { image: 'postgres:16', 'allow-host-networks': {}, disable: {}, privileged: {} },
  },
  network: { lan: { prefix: '172.20.0.0/24' }, dmz: { prefix: '172.21.0.0/24' } },
}
const path = (name: string, ...rest: string[]) => ['container', 'name', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const entry = (name: string) => within(screen.getByRole('group', { name }))
const cells = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
const runIn = (containerName: string) =>
  server.use(http.get('/api/system/self-upgrade', () => HttpResponse.json({ enabled: true, containerName })))

const showStates = (containers: object[]) =>
  server.use(http.get('/api/container/states', () => HttpResponse.json({ containers })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  useContainerImageUpdateChecksStore.setState({ checks: {} })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: CONTAINER })))
})

async function openForm() {
  renderWithProviders(<ContainersPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add container' }))
  await waitFor(() => expect(field('Name')).toHaveFocus())
}

describe('ContainersPage', () => {
  it('lists the containers', async () => {
    renderWithProviders(<ContainersPage />)
    expect(await screen.findByRole('link', { name: 'web' })).toHaveAttribute('href', '/container/containers/web')
    expect(cells()).toEqual([
      ['dbDisabledPrivileged', '', 'postgres:16', 'shared with router', 'none', ''],
      ['web', '', 'nginx:1.25', 'lan', '8080→80/tcp', 'Web server'],
    ])
  })

  it('shows the state of the containers that should run', async () => {
    const running = { state: 'running', exitCode: 0, restarts: 0 }
    const states: [object, string][] = [
      [{ ...running, health: 'healthy', upFor: '3 days' }, 'Running, healthy for 3 days'],
      [{ ...running, upFor: 'about an hour', restarts: 2 }, 'Running for about an hour, 2 restarts'],
      [{ ...running, health: 'starting', upFor: '4 seconds' }, 'Starting for 4 seconds'],
      [{ ...running, health: 'unhealthy', restarts: 1 }, 'Unhealthy 1 restart'],
      [{ ...running, state: 'restarting' }, 'Restarting '],
      [{ ...running, state: 'exited', exitCode: 137 }, 'Exited, exit code 137 '],
      [{ ...running, state: '' }, 'Unknown '],
    ]
    for (const [state, text] of states) {
      showStates([{ name: 'web', ...state }, { name: 'db', ...running }])
      const { unmount } = renderWithProviders(<ContainersPage />)
      await waitFor(() => expect(cells().map((row) => row[1])).toEqual(['', text]))
      unmount()
    }
  })

  it('says that a container is not running only if that is certain', async () => {
    let answer = () => {}
    const answered = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.get('/api/container/states', async () => {
        await answered
        return HttpResponse.json({ containers: [] })
      }),
    )
    queueChanges([{ op: 'set', path: path('cache', 'image'), value: 'redis:7' }], { kind: 'new', text: 'cache' })
    const { queryClient } = renderWithProviders(<ContainersPage />)
    await screen.findByText('web')
    const stateCells = () => cells().map(([name, state]) => [name, state])
    expect(stateCells().map(([, state]) => state)).toEqual(['', '', ''])
    answer()
    await screen.findByText('Not running')
    expect(stateCells()).toEqual([
      ['cacheNew', ''],
      ['dbDisabledPrivileged', ''],
      ['web', 'Not running'],
    ])

    server.use(http.get('/api/container/states', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    await act(() => queryClient.refetchQueries({ queryKey: ['container-states'] }))
    expect(await screen.findByText('Failed to load the state of the containers.')).toBeInTheDocument()
    expect(screen.queryByText('Not running')).not.toBeInTheDocument()
    expect(screen.getByText('nginx:1.25')).toBeInTheDocument()
  })

  it('waits for the new state of a container that was just committed', async () => {
    const web = { name: 'web', state: 'running', exitCode: 0, restarts: 0 }
    showStates([web])
    const { queryClient } = renderWithProviders(<ContainersPage />)
    await screen.findByText('Running')

    let answer = () => {}
    const answered = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.get('/api/config/tree', () =>
        HttpResponse.json({ data: { ...CONTAINER, name: { ...CONTAINER.name, cache: { image: 'redis:7' } } } }),
      ),
      http.get('/api/container/states', async () => {
        await answered
        return HttpResponse.json({ containers: [web] })
      }),
    )
    act(() => invalidateConfigQueries(queryClient))
    await screen.findByText('cache')
    expect(screen.queryByText('Not running')).not.toBeInTheDocument()
    expect(screen.getByText('Running')).toBeInTheDocument()
    answer()
    expect(await screen.findByText('Not running')).toBeInTheDocument()
  })

  it('does not ask for a state if no container should run', async () => {
    const asked = vi.fn()
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: { name: { db: CONTAINER.name.db } } })),
      http.get('/api/container/states', () => {
        asked()
        return HttpResponse.json({ containers: [] })
      }),
    )
    renderWithProviders(<ContainersPage />)
    await screen.findByText('db')
    expect(asked).not.toHaveBeenCalled()
  })

  it('remembers that there is an update, as long as the image is the same', async () => {
    const result = {
      enabled: true,
      currentTag: '1',
      recognized: true,
      latestTag: '2',
      updateAvailable: true,
      newImageRef: 'x:2',
    }
    const { setCheck } = useContainerImageUpdateChecksStore.getState()
    setCheck('web', 'nginx:1.25', result)
    setCheck('db', 'postgres:15', result)
    renderWithProviders(<ContainersPage />)
    await screen.findByText('web')
    // The checks are off.
    expect(cells().map(([name]) => name)).toEqual(['dbDisabledPrivileged', 'web'])

    cleanup()
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'r1', version: '1.5', containerUpdateChecksEnabled: true }),
      ),
    )
    renderWithProviders(<ContainersPage />)
    await screen.findByText('Update available')
    expect(cells().map(([name]) => name)).toEqual(['dbDisabledPrivileged', 'webUpdate available'])
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<ContainersPage />)
    expect(await screen.findByText(/failed to load container configuration/i)).toBeInTheDocument()
  })

  it('adds a container with ports, volumes and variables in one go', async () => {
    await openForm()
    await fill(field('Name'), 'cache')
    await fill(choice('Image'), 'redis:7')
    await userEvent.selectOptions(choice('Network'), 'lan')
    await userEvent.type(choice('Fixed addresses'), '172.20.0.9')

    await click('Add port')
    await fill(entry('port 1').getByRole('textbox', { name: 'Name' }), 'redis')
    await fill(field('Port on the router'), '6379')
    await fill(field('Port in the container'), '6379')

    await click('Add volume')
    await fill(entry('volume 1').getByRole('textbox', { name: 'Name' }), 'data')
    await fill(field('Path on the router'), '/config/redis')
    await fill(field('Path in the container'), '/data')

    await click('Add variable')
    await fill(entry('variable 1').getByRole('textbox', { name: 'Name' }), 'REDIS_PASSWORD')
    await fill(screen.getByLabelText(/^Value/), 'hunter2')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: path('cache', 'image'), value: 'redis:7' },
      { op: 'set', path: path('cache', 'network', 'lan') },
      { op: 'set', path: path('cache', 'network', 'lan', 'address'), value: '172.20.0.9', additive: true },
      { op: 'set', path: path('cache', 'port', 'redis', 'source'), value: '6379' },
      { op: 'set', path: path('cache', 'port', 'redis', 'destination'), value: '6379' },
      { op: 'set', path: path('cache', 'volume', 'data', 'source'), value: '/config/redis' },
      { op: 'set', path: path('cache', 'volume', 'data', 'destination'), value: '/data' },
      { op: 'set', path: path('cache', 'environment', 'REDIS_PASSWORD', 'value'), value: 'hunter2' },
    ])
    expect(cells()[0][0]).toBe('cacheNew')
    expect(document.body.innerHTML + JSON.stringify({ ...sessionStorage })).not.toContain('hunter2')
  }, 20_000)

  it('needs an image and exactly one kind of network', async () => {
    await openForm()
    await fill(field('Name'), 'cache')
    await click('Queue changes')
    expect(choice('Image')).toHaveAccessibleDescription('Enter an image.')
    expect(choice('Network')).toHaveAccessibleDescription(/^Choose a network/)
    expect(queuedOps()).toEqual([])

    await fill(choice('Image'), 'redis:7')
    await userEvent.selectOptions(choice('Network'), 'lan')
    await userEvent.click(screen.getByRole('checkbox', { name: "Share the router's network" }))
    expect(choice('Network')).toBeDisabled()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('cache', 'image'), value: 'redis:7' },
      { op: 'set', path: path('cache', 'allow-host-networks') },
    ])
  })

  it('does not lose half an entry', async () => {
    await openForm()
    await fill(field('Name'), 'web')
    expect(field('Name')).toHaveAccessibleDescription('web already exists. Enter another one.')
    await click('Add port')
    await click('Add port')
    for (const name of ['port 1', 'port 2']) await fill(entry(name).getByRole('textbox', { name: 'Name' }), 'http')
    await click('Add variable')
    await click('Queue changes')
    expect(entry('port 1').getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription('Already in the list. Enter another one.')
    expect(entry('port 2').getByRole('textbox', { name: 'Port on the router' })).toHaveAccessibleDescription('Enter a port.')
    expect(entry('variable 1').getByRole('textbox', { name: 'Value' })).toHaveAccessibleDescription('Enter a value.')

    await click('Cancel')
    expect(screen.getByText(/has not been queued yet/)).toBeInTheDocument()
    await click('Discard')
    expect(queuedOps()).toEqual([])
  }, 20_000)

  it('offers to pull an image that is not on the router', async () => {
    let images = [{ id: 'a', tags: ['docker.io/library/nginx:1.25'] }]
    let answer = () => HttpResponse.json({ error: 'Error: no such image' }, { status: 422 }) as Response
    server.use(
      http.get('/api/container/images', () => HttpResponse.json({ images })),
      http.post('/api/container/images', () => answer()),
    )
    await openForm()
    await fill(choice('Image'), 'nginx:1.25')
    expect(screen.queryByRole('button', { name: 'Pull now' })).not.toBeInTheDocument()
    await fill(choice('Image'), 'redis:7')
    await userEvent.click(await screen.findByRole('button', { name: 'Pull now' }))
    expect(await screen.findByText('Error: no such image')).toBeInTheDocument()

    answer = () => {
      images = [{ id: 'b', tags: ['docker.io/library/redis:7'] }]
      return HttpResponse.json({ message: 'pulled' })
    }
    await click('Pull now')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Pull now' })).not.toBeInTheDocument())
    expect(queuedOps()).toEqual([])
  })

  it('asks before deleting a container if this app could run in it', async () => {
    renderWithProviders(<ContainersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete container web' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(/If this is the container that this app runs in/)
    expect(queuedOps()).toEqual([])
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('web') }])
  })

  it('only asks for its own container if it knows that', async () => {
    runIn('db')
    renderWithProviders(<ContainersPage />)
    await screen.findByText('This app')
    await click('Delete container web')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('web') }])
    await click('Delete container db')
    expect(screen.getByRole('dialog')).toHaveTextContent(/^.*This app runs in this container\. After the commit/)
    await click('Cancel')
    expect(queuedOps()).toHaveLength(1)
  })

  it('asks before it disables its own container', async () => {
    runIn('web')
    renderWithProviders(<ContainersPage />)
    await screen.findByText('This app')
    await click('Disable container web')
    expect(screen.getByRole('dialog', { name: 'Disable container web?' })).toHaveTextContent(/you can no longer reach the app/)
    await click('Disable')
    expect(queuedOps().at(-1)).toEqual({ op: 'set', path: path('web', 'disable') })
  })

  it('asks before it enables a container that shares the network of the router', async () => {
    runIn('web')
    renderWithProviders(<ContainersPage />)
    await screen.findByText('This app')
    await click('Enable container db')
    expect(screen.getByRole('dialog', { name: 'Enable container db?' })).toHaveTextContent(/shares the router's network/)
    expect(queuedOps()).toEqual([])
    await click('Cancel')
    expect(queuedOps()).toEqual([])
    await click('Enable container db')
    await click('Enable')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('db', 'disable') }])
  })

  it('asks before it enables its own container, and otherwise enables at once', async () => {
    const disabled = (image: string) => ({ image, network: { lan: {} }, disable: {} })
    const data = { ...CONTAINER, name: { web: disabled('nginx:1.25'), cache: disabled('redis:7') } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
    runIn('web')
    renderWithProviders(<ContainersPage />)
    await screen.findByText('This app')
    await click('Enable container cache')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('cache', 'disable') }])
    await click('Enable container web')
    expect(screen.getByRole('dialog', { name: 'Enable container web?' })).toHaveTextContent(/^.*This app runs in this container\. Enabling it restarts/)
    await click('Enable')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: path('web', 'disable') })
  })

  it('asks before it enables any container while it does not know its own', async () => {
    const data = { ...CONTAINER, name: { cache: { image: 'redis:7', network: { lan: {} }, disable: {} } } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
    renderWithProviders(<ContainersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Enable container cache' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(/If this is the container that this app runs in/)
    expect(queuedOps()).toEqual([])
  })

  it('keeps an open question open while a failed query is tried again', async () => {
    // Without data, a failed query is pending again with each try.
    let release = () => {}
    let gate: Promise<void> | undefined
    server.use(
      http.get('/api/system/self-upgrade', async () => {
        await gate
        return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
      }),
    )
    const { queryClient } = renderWithProviders(<ContainersPage />)
    await screen.findByText('web')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Disable container web' })).not.toHaveAttribute('aria-disabled'),
    )
    await click('Disable container web')
    expect(screen.getByRole('dialog', { name: 'Disable container web?' })).toHaveTextContent(/If this is the container/)

    gate = new Promise<void>((resolve) => (release = resolve))
    const again = queryClient.refetchQueries({ queryKey: ['self-upgrade'] })
    await waitFor(() => expect(queryClient.getQueryState(['self-upgrade'])?.status).toBe('pending'))
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(screen.getByRole('dialog', { name: 'Disable container web?' })).toBeInTheDocument()
    release()
    await act(() => again)
    expect(screen.getByRole('dialog', { name: 'Disable container web?' })).toBeInTheDocument()
  })

  it('locks the buttons until it knows the container of this app', async () => {
    server.use(http.get('/api/system/self-upgrade', () => new Promise(() => {})))
    renderWithProviders(<ContainersPage />)
    await screen.findByText('web')
    for (const name of ['Disable container web', 'Enable container db', 'Delete container web']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true')
    }
    await click('Disable container web')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })
})
