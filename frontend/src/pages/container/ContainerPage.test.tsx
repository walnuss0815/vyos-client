import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { enterPassword, fill, renderWithProviders, routerHas } from '../../test/testUtils'
import ContainerPage from './ContainerPage'

const CONTAINER = {
  name: {
    web: {
      image: 'nginx:1.25',
      network: { lan: { address: '172.20.0.5' } },
      environment: { TZ: { value: 'UTC' }, DB_PASSWORD: { value: '••••••••' } },
      volume: { data: { source: '/var/web', destination: '/data' } },
      'health-check': { command: 'true' },
    },
  },
  network: { lan: { prefix: '172.20.0.0/24' } },
}
const path = (...rest: string[]) => ['container', 'name', 'web', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const entry = (name: string) => within(screen.getByRole('group', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: CONTAINER })))
})

async function open(name = 'web') {
  const rendered = renderWithProviders(
    <Routes>
      <Route path="/container/containers" element="The list" />
      <Route path="/container/containers/:name" element={<ContainerPage />} />
    </Routes>,
    { route: `/container/containers/${name}` },
  )
  await screen.findByRole('link', { name: 'Containers' })
  return rendered
}

describe('ContainerPage', () => {
  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<ContainerPage />)
    expect(await screen.findByText(/failed to load container configuration/i)).toBeInTheDocument()
  })

  it('shows the state of the container, and stays usable without it', async () => {
    const web = { name: 'web', state: 'running', health: 'unhealthy', upFor: '3 days', exitCode: 0, restarts: 0 }
    server.use(http.get('/api/container/states', () => HttpResponse.json({ containers: [web] })))
    await open()
    expect(await screen.findByText('Unhealthy')).toBeInTheDocument()
    expect(screen.getByText('for 3 days')).toBeInTheDocument()

    server.use(http.get('/api/container/states', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    cleanup()
    await open()
    expect(await screen.findByText('Failed to load the state of the container.')).toBeInTheDocument()
    expect(screen.queryByText('Not running')).not.toBeInTheDocument()
    expect(field('Check command')).toBeEnabled()
  })

  it('offers to check for updates only if that is switched on', async () => {
    const info = (containerUpdateChecksEnabled: boolean) =>
      server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '1.5', containerUpdateChecksEnabled })))
    info(true)
    await open()
    expect(await screen.findByRole('button', { name: 'Check for update' })).toBeInTheDocument()

    cleanup()
    info(false)
    const loaded = vi.fn()
    server.events.on('response:mocked', ({ request }) => void (request.url.endsWith('/system/info') && loaded()))
    await open()
    expect(screen.queryByRole('button', { name: 'Check for update' })).not.toBeInTheDocument()
    await waitFor(() => expect(loaded).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Check for update' })).not.toBeInTheDocument()
    server.events.removeAllListeners()
  })

  // A health check that was typed in used to be lost without its own button.
  it('queues everything that was entered, from all groups', async () => {
    await open()
    await fill(field('Check command'), 'curl localhost')
    await fill(field('Retries'), '3')
    await click('Program')
    await fill(field('Host name'), 'web1')
    await click('Limits and log')
    await fill(field('Memory in MB'), '1024')
    await fill(field('Time to stop in seconds'), '45')
    await click('Add directory')
    await fill(entry('directory 1').getByRole('textbox', { name: 'Name' }), 'run')
    await fill(entry('directory 1').getByRole('textbox', { name: 'Path in the container' }), '/run')
    await fill(field('Size in MB'), '64')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Belongs to the user of the container' }))
    await click('Add label')
    await fill(entry('label 1').getByRole('textbox', { name: 'Name' }), 'team')
    await fill(entry('label 1').getByRole('textbox', { name: 'Value' }), 'net')
    await click('Add parameter')
    await fill(entry('parameter 1').getByRole('textbox', { name: 'Name' }), 'net.core.somaxconn')
    await fill(entry('parameter 1').getByRole('textbox', { name: 'Value' }), '1024')
    await click('Add device')
    await fill(entry('device 1').getByRole('textbox', { name: 'Name' }), 'tun')
    await fill(field('Device on the router'), '/dev/net/tun')
    await fill(field('Device in the container'), '/dev/net/tun')
    await userEvent.click(screen.getByRole('checkbox', { name: 'net-admin' }))
    await userEvent.click(screen.getByRole('checkbox', { name: "Share the router's processes" }))
    await userEvent.click(screen.getByRole('checkbox', { name: "Share the router's control groups" }))
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: path('host-name'), value: 'web1' },
      { op: 'set', path: path('stop-timeout'), value: '45' },
      { op: 'set', path: path('memory'), value: '1024' },
      { op: 'set', path: path('allow-host-pid') },
      { op: 'set', path: path('allow-host-cgroups') },
      { op: 'set', path: path('capability'), value: 'net-admin', additive: true },
      { op: 'set', path: path('health-check', 'command'), value: 'curl localhost' },
      { op: 'set', path: path('health-check', 'retry'), value: '3' },
      { op: 'set', path: path('tmpfs', 'run', 'destination'), value: '/run' },
      { op: 'set', path: path('tmpfs', 'run', 'size'), value: '64' },
      { op: 'set', path: path('tmpfs', 'run', 'chown') },
      { op: 'set', path: path('device', 'tun', 'source'), value: '/dev/net/tun' },
      { op: 'set', path: path('device', 'tun', 'destination'), value: '/dev/net/tun' },
      { op: 'set', path: path('label', 'team', 'value'), value: 'net' },
      { op: 'set', path: path('sysctl', 'parameter', 'net.core.somaxconn', 'value'), value: '1024' },
    ])
    expect(screen.getByText('Changed')).toBeInTheDocument()
    expect(field('Check command')).toHaveValue('curl localhost')
  }, 20_000)

  it('reveals and replaces a secret variable, but never removes only its value', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'hunter2' })))
    await open()
    const secret = entry('variable 1')
    expect(secret.getByLabelText(/^Value/)).toHaveValue('')
    expect(secret.queryByRole('button', { name: 'Remove Value' })).not.toBeInTheDocument()
    await userEvent.click(secret.getByRole('button', { name: 'Reveal Value' }))
    await enterPassword()
    expect(await secret.findByText('hunter2')).toBeInTheDocument()

    await fill(secret.getByLabelText(/^Value/), 'new-secret')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: path('environment', 'DB_PASSWORD', 'value'), value: 'new-secret' }])
    expect(document.body.innerHTML + JSON.stringify({ ...sessionStorage })).not.toContain('new-secret')
  })

  it('keeps a revealed variable when the configuration is fetched again, but hides it after a commit or when its container is deleted', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'hunter2' })))
    const { queryClient } = await open()
    const reveal = async () => {
      await userEvent.click(entry('variable 1').getByRole('button', { name: 'Reveal Value' }))
      await enterPassword()
      await screen.findByText('hunter2')
    }
    await reveal()
    await act(() => queryClient.refetchQueries({ queryKey: ['config-tree', 'container'] }))
    expect(screen.getByText('hunter2')).toBeInTheDocument()
    act(() => invalidateConfigQueries(queryClient))
    expect(screen.queryByText('hunter2')).not.toBeInTheDocument()
    await reveal()
    act(() => queueChanges([{ op: 'delete', path: path() }], { kind: 'deleted', text: 'web' }))
    expect(screen.queryByText('hunter2')).not.toBeInTheDocument()
  })

  it('says what an upgrade of VyOS deletes, and what gives access to the router', async () => {
    await open()
    expect(screen.getByText(/Only what is below \/config survives/)).toBeInTheDocument()
    await fill(field('Path on the router'), '/config/web')
    expect(screen.queryByText(/survives/)).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Privileged' })).toHaveAccessibleDescription(/controls the router/)
  })

  it('rejects what VyOS rejects', async () => {
    await open()
    await click('Program')
    await fill(field('Group ID'), '1000')
    await fill(field('Command'), 'sh -c "true"')
    expect(field('Command')).toHaveAccessibleDescription(/&quot;/)
    await click('Add parameter')
    await fill(entry('parameter 1').getByRole('textbox', { name: 'Name' }), 'net.core.somaxconn')
    await userEvent.click(screen.getByRole('checkbox', { name: "Share the router's network" }))
    await click('Queue changes')
    expect(field('User ID')).toHaveAccessibleDescription('A group ID needs a user ID.')
    expect(entry('parameter 1').getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(/^Not possible/)
    expect(queuedOps()).toEqual([])
  })

  it('shows and changes a container that is only queued', async () => {
    queueChanges(
      [
        { op: 'set', path: ['container', 'name', 'cache', 'image'], value: 'redis:7' },
        { op: 'set', path: ['container', 'name', 'cache', 'network', 'lan'] },
      ],
      { kind: 'new', text: 'container cache' },
    )
    await open('cache')
    expect(screen.getByText('New')).toBeInTheDocument()
    // The router doesn't have it yet.
    expect(screen.queryByRole('button', { name: 'Show log' })).not.toBeInTheDocument()
    await fill(field('Description'), 'Cache')
    await click('Queue changes')
    expect(queuedOps().at(-1)).toEqual({ op: 'set', path: ['container', 'name', 'cache', 'description'], value: 'Cache' })
  })

  it('loads the log only on request, and keeps what was typed', async () => {
    const requested = vi.fn()
    server.use(
      http.get('/api/logs', ({ request }) => {
        requested(new URL(request.url).searchParams.get('container'))
        return HttpResponse.json({ lines: ['web started', 'web stopped'], truncated: false })
      }),
    )
    await open()
    await fill(field('Description'), 'Front')
    expect(requested).not.toHaveBeenCalled()

    await click('Show log')
    expect(await screen.findByText(/web stopped/)).toBeInTheDocument()
    expect(requested).toHaveBeenCalledWith('web')
    // The button stays where it is, and keeps the focus.
    expect(screen.getByRole('button', { name: 'Show log' })).toHaveFocus()
    expect(field('Description')).toHaveValue('Front')
    await fill(screen.getByRole('textbox', { name: 'Filter' }), 'started')
    expect(screen.queryByText(/web stopped/)).not.toBeInTheDocument()
    expect(screen.getByText(/web started/)).toBeInTheDocument()
  })

  it('shows a failed log in its section, and the rest stays usable', async () => {
    server.use(http.get('/api/logs', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    await open()
    await click('Show log')
    expect(await screen.findByText('Failed to load this log.')).toBeInTheDocument()
    expect(field('Check command')).toBeEnabled()
    await click('Delete container web')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it.each([
    ['does not know its container', undefined, /If this is the container that this app runs in, you lose access to it/],
    ['runs in it', 'web', /^This app runs in this container\. After the commit/],
  ])('warns in red when the box disables the container, if this app %s', async (_name, own, text) => {
    if (own) server.use(http.get('/api/system/self-upgrade', () => HttpResponse.json({ enabled: true, containerName: own })))
    await open()
    expect(screen.queryByText(text)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this container' }))
    expect(screen.getByText(text)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this container' }))
    expect(screen.queryByText(text)).not.toBeInTheDocument()
  })

  it('warns when the box enables its own container, or one that shares the network of the router', async () => {
    const disabled = { image: 'nginx:1.25', 'allow-host-networks': {}, disable: {} }
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: { ...CONTAINER, name: { web: disabled } } })),
      http.get('/api/system/self-upgrade', () => HttpResponse.json({ enabled: true, containerName: 'other' })),
    )
    await open()
    expect(screen.queryByText(/shares the router's network: once it runs/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this container' }))
    expect(screen.getByText(/It shares the router's network: once it runs/)).toBeInTheDocument()
    expect(screen.queryByText(/This app runs in this container/)).not.toBeInTheDocument()

    cleanup()
    server.use(http.get('/api/system/self-upgrade', () => HttpResponse.json({ enabled: true, containerName: 'web' })))
    await open()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this container' }))
    expect(await screen.findByText(/^This app runs in this container\. Enabling it restarts/)).toBeInTheDocument()
  })

  it('warns on the page of its own container, and before deleting it', async () => {
    server.use(http.get('/api/system/self-upgrade', () => HttpResponse.json({ enabled: false, containerName: 'web' })))
    await open()
    expect(await screen.findByText(/^This app runs in this container, and each change/)).toBeInTheDocument()
    await click('Delete container web')
    expect(screen.getByRole('dialog')).toHaveTextContent(/you can no longer reach the app/)
    await click('Delete')
    expect(screen.getByText('The list')).toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'delete', path: path() }])
  })
})

it('leaves out the options that the router lacks, and groups without any', async () => {
  const options = ['image', 'memory', 'privileged', 'allow-host-pid', 'tmpfs * destination', 'tmpfs * size']
  routerHas(options.map((option) => `container name * ${option}`))
  await open()
  expect(screen.queryByText('Health check')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Check command')).not.toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: "Share the router's control groups" })).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: "Share the router's processes" })).toBeInTheDocument()
  await click('Add directory')
  expect(entry('directory 1').getByRole('textbox', { name: 'Size in MB' })).toBeInTheDocument()
  expect(entry('directory 1').queryByRole('checkbox')).not.toBeInTheDocument()
  await click('Remove directory 1')

  await click('Limits and log')
  expect(screen.queryByLabelText('Time to stop in seconds')).not.toBeInTheDocument()
  await fill(field('Memory in MB'), '256')
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: path('memory'), value: '256' }])
})

it('offers only the capabilities that VyOS accepts, and keeps one that is set', async () => {
  server.use(
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.03' })),
    http.get('/api/config/tree', () => HttpResponse.json({ data: { name: { web: { image: 'nginx', capability: 'chown' } } } })),
  )
  await open()
  const group = within(await screen.findByRole('group', { name: 'Capabilities' }))
  await waitFor(() => expect(group.queryByRole('checkbox', { name: 'sys-rawio' })).not.toBeInTheDocument())
  expect(group.getByRole('checkbox', { name: 'chown' })).toBeChecked()
  expect(group.getByRole('checkbox', { name: 'sys-time' })).toBeInTheDocument()
})
