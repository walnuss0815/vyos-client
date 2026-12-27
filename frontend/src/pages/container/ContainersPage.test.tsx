import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { useContainerImageUpdateChecksStore } from '../../store/containerImageUpdateChecks'
import { usePendingChangesStore } from '../../store/pendingChanges'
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
      ['dbDisabledPrivileged', 'postgres:16', 'shared with router', 'none', ''],
      ['web', 'nginx:1.25', 'lan', '8080→80/tcp', 'Web server'],
    ])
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
    expect(field('Name')).toHaveAccessibleDescription('web already exists.')
    await click('Add port')
    await click('Add port')
    for (const name of ['port 1', 'port 2']) await fill(entry(name).getByRole('textbox', { name: 'Name' }), 'http')
    await click('Add variable')
    await click('Queue changes')
    expect(entry('port 1').getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription('Already in the list.')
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
})
