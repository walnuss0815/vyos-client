import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Link } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { treeAddress } from '../../lib/configTreeLink'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { useConfirmWindowStore } from '../../store/confirmWindow'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { useSessionStore } from '../../store/session'
import { server } from '../../test/mocks/server'
import { enterPassword, fill, renderWithProviders } from '../../test/testUtils'
import TreePage from './TreePage'

const MASK = '••••••••'

const TREE = {
  system: {
    'host-name': 'router1',
    'name-server': ['1.1.1.1', '9.9.9.9'],
    option: {},
    login: { user: { admin: { authentication: { 'encrypted-password': MASK } } } },
  },
  service: { https: { api: { rest: {}, keys: { id: { ui: { key: MASK } } } } }, snmp: { community: [MASK, MASK] } },
}

const ops = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const groups = () => new Set(usePendingChangesStore.getState().changes.map((c) => c.group)).size
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => userEvent.click(button(name))
const row = (name: string) => button(name).closest('li')!

async function renderTree(data: unknown = TREE, route?: string) {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
  const { queryClient } = renderWithProviders(
    <>
      <TreePage />
      <Link to={treeAddress(['service', 'snmp'])}>SNMP</Link>
      <Link to="#content">Skip to content</Link>
    </>,
    { route },
  )
  await screen.findByRole('list', { name: 'Configuration' })
  return queryClient
}

async function expand(...names: string[]) {
  for (const name of names) await click(name)
}

async function submit() {
  await click('Queue changes')
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  useConfirmWindowStore.setState({ window: null })
  useSessionStore.setState({ user: 'admin' })
  sessionStorage.clear()
})

describe('after a commit', () => {
  /** Holds back the next configuration until the returned function is called. */
  function holdBack(data: unknown) {
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    server.use(
      http.get('/api/config/tree', async () => {
        await released
        return HttpResponse.json({ data })
      }),
    )
    return () => act(async () => release())
  }
  const RULES = { rule: { '5': { action: 'accept' }, '10': { action: 'drop' } }, port: ['1', '2'], key: [MASK, MASK] }
  const CHANGES = /^(Add|Edit|Delete|Restore|Clear)/
  const unlocked = () =>
    screen
      .getAllByRole('button', { name: CHANGES })
      .filter((element) => !(element as HTMLButtonElement).disabled && element.getAttribute('aria-disabled') !== 'true')

  it('nothing can be changed until the new configuration is loaded', async () => {
    const queryClient = await renderTree(RULES)
    await expand('rule', '5', '10')
    expect(unlocked()).toHaveLength(screen.getAllByRole('button', { name: CHANGES }).length)
    const release = holdBack({ ...RULES, rule: { '10': { action: 'accept' }, '20': { action: 'drop' } } })
    act(() => invalidateConfigQueries(queryClient))
    expect(unlocked()).toEqual([])
    expect(screen.getByText(/^The router has a newer configuration/)).toBeInTheDocument()
    await click('Delete rule 10')
    await click('Edit rule 10 action')
    expect(ops()).toEqual([])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await release()
    await screen.findByText('20')
    await waitFor(() => expect(unlocked()).toHaveLength(screen.getAllByRole('button', { name: CHANGES }).length))
    expect(screen.queryByText(/^The router has a newer configuration/)).not.toBeInTheDocument()
  })

  it('is unlocked too if nothing has changed', async () => {
    const queryClient = await renderTree(RULES)
    act(() => invalidateConfigQueries(queryClient))
    expect(unlocked()).toEqual([])
    await waitFor(() => expect(unlocked()).not.toEqual([]))
  })

  it('is locked when a change of the commit that is not confirmed leaves the queue', async () => {
    await renderTree(RULES)
    await expand('rule')
    act(() => {
      queueChanges([{ op: 'delete', path: ['rule', '10'] }], { kind: 'deleted', text: 'rule 10' })
      const { changes } = usePendingChangesStore.getState()
      useConfirmWindowStore
        .getState()
        .open({ kind: 'commit', endsAt: Date.now() + 60_000, changes, alsoSave: false, owner: null })
    })
    expect(unlocked()).not.toEqual([])
    await click('Restore rule 10')
    expect(ops()).toEqual([])
    expect(unlocked()).toEqual([])
    expect(screen.getByText(/^The last change is not confirmed yet/)).toBeInTheDocument()
  })

  it.each(['Edit rule 10 action', 'Add to rule 10'])('the form of "%s" queues nothing anymore', async (open) => {
    const queryClient = await renderTree(RULES)
    await expand('rule', '10')
    await click(open)
    act(() => invalidateConfigQueries(queryClient))
    const drawer = within(screen.getByRole('dialog'))
    expect(drawer.getByText(/changed after you opened this form/)).toBeInTheDocument()
    expect(drawer.getByRole('button', { name: 'Queue changes' })).toBeDisabled()
  })
})

describe('the tree', () => {
  it('starts folded and says what is expanded', async () => {
    await renderTree()
    expect(screen.queryByText('router1')).not.toBeInTheDocument()
    expect(button('system')).toHaveAttribute('aria-expanded', 'false')
    await expand('system')
    expect(button('system')).toHaveAttribute('aria-expanded', 'true')
    expect(within(screen.getByRole('list', { name: 'system' })).getByText('router1')).toBeVisible()
  })

  it('shows an error if it cannot be loaded', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<TreePage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the configuration.')
    expect(button('Add node')).toBeDisabled()
  })

  it('downloads what is on the router, without the queue', async () => {
    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b) => {
      blob = b as Blob
      return 'blob:mock-url'
    })
    URL.revokeObjectURL = vi.fn()
    HTMLAnchorElement.prototype.click = vi.fn()
    renderWithProviders(<TreePage />)
    expect(button('Download')).toBeDisabled()
    await screen.findByRole('list', { name: 'Configuration' })
    act(() => queueChanges([{ op: 'set', path: ['vrf'] }], { kind: 'new', text: 'vrf' }))
    await click('Download')
    expect(blob?.size).toBe(JSON.stringify({ system: { 'host-name': 'test-router' } }, null, 2).length)
  })

  it('shows long lists in part, but never hides a queued change', async () => {
    const members = Object.fromEntries(Array.from({ length: 210 }, (_, i) => [`n${i}`, {}]))
    await renderTree({ big: members, list: { address: Array.from({ length: 210 }, (_, i) => `a${i}`) } })
    act(() => {
      queueChanges([{ op: 'delete', path: ['big', 'n205'] }], { kind: 'deleted', text: 'x' })
      queueChanges([{ op: 'delete', path: ['list', 'address'], value: 'a205' }], { kind: 'deleted', text: 'y' })
    })
    await expand('big')
    expect(screen.getByText('n199')).toBeInTheDocument()
    expect(screen.queryByText('n200')).not.toBeInTheDocument()
    expect(screen.getByText('n205')).toBeInTheDocument()
    await click('Show 9 more')
    expect(screen.getByText('n209')).toBeInTheDocument()

    await expand('big', 'list')
    expect(screen.getByText('a205')).toBeInTheDocument()
    expect(button('Show 9 more')).toBeInTheDocument()
  })
})

describe('a link to a path', () => {
  const current = () => document.querySelector('[aria-current]')

  it('opens the path, marks it and scrolls to it', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    await renderTree(TREE, treeAddress(['system', 'login']))
    expect(button('login')).toHaveAttribute('aria-expanded', 'true')
    expect(button('user')).toHaveAttribute('aria-expanded', 'false')
    expect(button('service')).toHaveAttribute('aria-expanded', 'false')
    expect(current()).toContainElement(button('login'))
    expect(scroll.mock.contexts).toEqual([current()])

    await userEvent.click(screen.getByRole('link', { name: 'SNMP' }))
    expect(current()).toContainElement(button('snmp'))
    expect(scroll.mock.contexts.at(-1)).toBe(current())
    // Also if it is already the address.
    await click('service')
    await userEvent.click(screen.getByRole('link', { name: 'SNMP' }))
    expect(button('snmp')).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(button('snmp')).toHaveAttribute('aria-expanded', 'true')
    scroll.mockRestore()
  })

  it('shows it in a long list too', async () => {
    const rules = Object.fromEntries(Array.from({ length: 210 }, (_, i) => [`n${i}`, { a: 'b' }]))
    await renderTree({ big: rules }, treeAddress(['big', 'n205']))
    expect(button('n205')).toHaveAttribute('aria-expanded', 'true')
    expect(button('Show 9 more')).toBeInTheDocument()
  })

  it.each(['#/nowhere/at/all', '#/%E0%A4%A', '#system'])('ignores %s', async (hash) => {
    await renderTree(TREE, `/config-tree/tree${hash}`)
    expect(button('system')).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('editing', () => {
  it('queues one entry for a new value, and none for the value on the router', async () => {
    await renderTree()
    await expand('system')
    await click('Edit system host-name')
    await fill(screen.getByRole('textbox', { name: 'Value' }), 'router2')
    await submit()
    expect(ops()).toEqual([
      { op: 'delete', path: ['system', 'host-name'] },
      { op: 'set', path: ['system', 'host-name'], value: 'router2' },
    ])
    expect(groups()).toBe(1)
    expect(within(row('Edit system host-name')).getByText('Changed')).toBeVisible()
    expect(row('Edit system host-name')).toHaveTextContent('router2')

    await click('Edit system host-name')
    expect(screen.getByRole('textbox', { name: 'Value' })).toHaveValue('router2')
    await fill(screen.getByRole('textbox', { name: 'Value' }), 'router3')
    await submit()
    expect(groups()).toBe(1)
    expect(ops()).toHaveLength(2)

    await click('Edit system host-name')
    await fill(screen.getByRole('textbox', { name: 'Value' }), 'router1')
    await submit()
    expect(ops()).toEqual([])
  })

  it('deletes the value again if its parent is replaced too', async () => {
    await renderTree()
    act(() =>
      queueChanges(
        [
          { op: 'delete', path: ['system'] },
          { op: 'set', path: ['system', 'host-name'], value: 'router2' },
        ],
        { kind: 'changed', text: 'system' },
      ),
    )
    await expand('system')
    await click('Edit system host-name')
    await fill(screen.getByRole('textbox', { name: 'Value' }), 'router3')
    await submit()
    expect(ops().slice(2)).toEqual([
      { op: 'delete', path: ['system', 'host-name'] },
      { op: 'set', path: ['system', 'host-name'], value: 'router3' },
    ])
    await click('Restore system host-name')
    expect(ops()).toEqual([])
  })

  it('demands a value', async () => {
    await renderTree()
    await expand('system')
    await click('Edit system host-name')
    await userEvent.clear(screen.getByRole('textbox', { name: 'Value' }))
    await submit()
    expect(screen.getByText('Enter a value.')).toBeVisible()
    expect(ops()).toEqual([])
  })

  it('keeps browser extensions out of the fields', async () => {
    await renderTree()
    await expand('system')
    await click('Edit system host-name')
    expect(screen.getByRole('textbox', { name: 'Value' })).toHaveAttribute('data-1p-ignore')
  })
})

describe('deleting and undoing', () => {
  it('marks a deleted node, offers no actions below it and restores it', async () => {
    await renderTree()
    await expand('service', 'snmp')
    await click('Delete service snmp')
    expect(ops()).toEqual([{ op: 'delete', path: ['service', 'snmp'] }])
    expect(within(row('Restore service snmp')).getByText('To be deleted')).toBeVisible()
    expect(within(row('Restore service snmp')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      null,
      'Restore service snmp',
    ])
    await click('Restore service snmp')
    expect(ops()).toEqual([])
  })

  it('deletes single values of a list and restores them, also all of them', async () => {
    await renderTree()
    await expand('system')
    await click('Delete system name-server 1.1.1.1')
    expect(ops()).toEqual([{ op: 'delete', path: ['system', 'name-server'], value: '1.1.1.1' }])
    await click('Restore system name-server 1.1.1.1')
    expect(ops()).toEqual([])

    await click('Delete system name-server 1.1.1.1')
    await click('Delete system name-server 9.9.9.9')
    await click('Restore system name-server')
    expect(ops()).toEqual([])

    await click('Delete system name-server')
    expect(ops()).toEqual([{ op: 'delete', path: ['system', 'name-server'] }])
  })

  it('drops a new node from the queue', async () => {
    await renderTree()
    act(() => queueChanges([{ op: 'set', path: ['vrf', 'name', 'red'] }], { kind: 'new', text: 'VRF red' }))
    expect(within(row('Delete vrf')).getByText('New')).toBeVisible()
    await click('Delete vrf')
    expect(ops()).toEqual([])
  })

  it.each([
    ['service', /lose access to this app/],
    ['system', /password of admin/],
  ])('asks before it deletes %s, which this app needs', async (name, warning) => {
    await renderTree()
    await click(`Delete ${name}`)
    expect(screen.getByRole('dialog')).toHaveTextContent(warning)
    expect(ops()).toEqual([])
    await click('Delete')
    expect(ops()).toEqual([{ op: 'delete', path: [name] }])
  })
})

describe('adding', () => {
  const node = () => screen.getByRole('textbox', { name: 'Node' })
  const value = () => screen.getByLabelText(/^Value/, { selector: 'input' })

  it('adds below a folded node and shows the result', async () => {
    await renderTree()
    await click('Add to system')
    await fill(node(), 'domain-name')
    await fill(value(), 'example.com')
    await submit()
    expect(ops()).toEqual([{ op: 'set', path: ['system', 'domain-name'], value: 'example.com' }])
    expect(screen.getByText('example.com')).toBeVisible()
  })

  it('adds below an empty node', async () => {
    await renderTree()
    await expand('system')
    await click('Add to system option')
    await fill(node(), 'reboot-on-panic')
    await submit()
    expect(ops()).toEqual([{ op: 'set', path: ['system', 'option', 'reboot-on-panic'], value: undefined }])
    expect(screen.getByText('reboot-on-panic')).toBeVisible()
  })

  it('adds several levels at once at the root', async () => {
    await renderTree()
    await click('Add node')
    await fill(node(), 'protocols static route 192.0.2.0/24 description')
    await fill(value(), 'a route')
    await submit()
    expect(ops()).toEqual([
      { op: 'set', path: ['protocols', 'static', 'route', '192.0.2.0/24', 'description'], value: 'a route' },
    ])
    await click('Add node')
    await fill(node(), 'pki ca "my ca"')
    await submit()
    expect(ops()[1].path).toEqual(['pki', 'ca', 'my ca'])
  })

  it('adds a value to a list, but not twice', async () => {
    await renderTree()
    await expand('system')
    await click('Add to system name-server')
    await fill(value(), '1.1.1.1')
    expect(screen.getByText('This value is already added.')).toBeVisible()
    await fill(value(), '8.8.8.8')
    await submit()
    expect(ops()).toEqual([{ op: 'set', path: ['system', 'name-server'], value: '8.8.8.8', additive: true }])
    await click('Delete system name-server 8.8.8.8')
    expect(ops()).toEqual([])
  })

  it('refuses a name that exists, and warns about a value that exists', async () => {
    await renderTree()
    await click('Add node')
    await submit()
    expect(screen.getByText('Enter a name.')).toBeVisible()
    await fill(node(), 'system option')
    expect(screen.getByText('This node already exists. Enter another one.')).toBeVisible()
    await fill(node(), 'system host-name')
    expect(screen.queryByText('This node already exists. Enter another one.')).not.toBeInTheDocument()
    expect(screen.getByText(/already has a value/)).toBeVisible()
    await fill(node(), 'system host-name router2')
    expect(screen.getByText('Enter what comes after host-name as the value.')).toBeVisible()
  })

  it('keeps a secret out of the name, the page and the queue bar', async () => {
    await renderTree()
    await click('Add to system')
    await fill(node(), 'login user bob authentication plaintext-password hunter2')
    expect(screen.getByText('Enter what comes after plaintext-password as the value.')).toBeVisible()
    await fill(node(), 'login user bob authentication plaintext-password')
    expect(value()).toHaveAttribute('type', 'password')
    await fill(value(), 'hunter2')
    await submit()
    expect(ops()[0].value).toBe('hunter2')
    expect(usePendingChangesStore.getState().changes[0].summary?.text).not.toContain('hunter2')
    await expand('login', 'user', 'bob', 'authentication')
    expect(document.body.innerHTML).not.toContain('hunter2')
    expect(sessionStorage.getItem('vyos-client-pending-changes')).not.toContain('hunter2')
  })
})

describe('secrets', () => {
  const KEY = 'service https api keys id ui key'
  const openKey = () => expand('service', 'https', 'api', 'keys', 'id', 'ui')

  it('are masked, and can be revealed and hidden', async () => {
    let body: unknown
    server.use(
      http.post('/api/config/reveal', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ value: 'REAL' })
      }),
    )
    await renderTree()
    await openKey()
    expect(screen.getByText(MASK)).toBeVisible()
    await click(`Reveal ${KEY}`)
    expect(body).toBeUndefined()
    await enterPassword()
    expect(await screen.findByText('REAL')).toBeVisible()
    expect(body).toEqual({ path: KEY.split(' '), password: 'pw' })
    expect(screen.getByRole('button', { name: `Hide ${KEY}` })).toHaveFocus()
    await click(`Hide ${KEY}`)
    expect(screen.queryByText('REAL')).not.toBeInTheDocument()
    await click(`Reveal ${KEY}`)
    expect(screen.getByLabelText('Your login password')).toHaveValue('')
    expect(screen.queryByText('REAL')).not.toBeInTheDocument()
  })

  it('stay masked if that fails', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ error: 'not allowed' }, { status: 403 })))
    await renderTree()
    await openKey()
    await click(`Reveal ${KEY}`)
    await enterPassword()
    expect(await screen.findByText('not allowed')).toBeVisible()
    expect(screen.getByText(MASK)).toBeVisible()
  })

  it('are not revealed any more once they are replaced', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'OLD' })))
    await renderTree()
    await openKey()
    await click(`Reveal ${KEY}`)
    await enterPassword()
    await screen.findByText('OLD')
    await click(`Edit ${KEY}`)
    await fill(screen.getByLabelText(/^Value/, { selector: 'input' }), 'NEW')
    await submit()
    await waitFor(() => expect(within(row(`Edit ${KEY}`)).getByText('Changed')).toBeVisible())
    expect(screen.queryByRole('button', { name: `Reveal ${KEY}` })).not.toBeInTheDocument()
    act(() => usePendingChangesStore.setState({ changes: [] }))
    expect(screen.queryByText('OLD')).not.toBeInTheDocument()
    expect(screen.queryByText('NEW')).not.toBeInTheDocument()
  })

  async function revealKey(value: string) {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value })))
    await click(`Reveal ${KEY}`)
    await enterPassword()
    await screen.findByText(value)
  }

  it('do not come back as the current value after they were deleted and added again', async () => {
    const queryClient = await renderTree()
    await openKey()
    await revealKey('OLD')
    await click(`Delete ${KEY}`)
    await click('Delete')
    // The row stays in the page all the time.
    const keyRow = row(`Reveal ${KEY}`)
    await click('Add to service https api keys id ui')
    await fill(screen.getByLabelText(/^Node/), 'key')
    await fill(screen.getByLabelText(/^Value/, { selector: 'input' }), 'NEW')
    await submit()
    expect(ops().map(({ op, value }) => [op, value])).toEqual([['delete', undefined], ['set', 'NEW']])
    act(() => {
      usePendingChangesStore.setState({ changes: [] })
      invalidateConfigQueries(queryClient)
    })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(row(`Reveal ${KEY}`)).toBe(keyRow)
    expect(within(keyRow).getByText(MASK)).toBeVisible()
    expect(screen.queryByText('OLD')).not.toBeInTheDocument()
  })

  it('are masked again when something above them is queued, but not for other changes', async () => {
    await renderTree()
    await openKey()
    await revealKey('OLD')
    const queue = (...path: string[]) =>
      act(() => queueChanges([{ op: 'delete', path }], { kind: 'deleted', text: 'x' }))
    queue('service', 'snmp')
    expect(screen.getByText('OLD')).toBeVisible()
    queue('service', 'https')
    expect(screen.queryByText('OLD')).not.toBeInTheDocument()
    // It is still on the router.
    await revealKey('OLD')
    act(() => usePendingChangesStore.setState({ changes: [] }))
    expect(screen.queryByText('OLD')).not.toBeInTheDocument()
  })

  it('are masked again when the configuration is fetched again with other data', async () => {
    const queryClient = await renderTree()
    await openKey()
    await revealKey('OLD')
    await act(() => queryClient.refetchQueries({ queryKey: ['config-tree'] }))
    expect(screen.getByText('OLD')).toBeVisible()
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { ...TREE, vrf: {} } })))
    await act(() => queryClient.refetchQueries({ queryKey: ['config-tree'] }))
    expect(screen.queryByText('OLD')).not.toBeInTheDocument()
  })

  it('stay when a request ends that was already running', async () => {
    const queryClient = await renderTree()
    await openKey()
    let answer = () => {}
    server.use(
      http.get('/api/config/tree', async () => {
        await new Promise<void>((resolve) => (answer = resolve))
        return HttpResponse.json({ data: TREE })
      }),
    )
    act(() => invalidateConfigQueries(queryClient))
    await revealKey('CURRENT')
    answer()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.getByText('CURRENT')).toBeVisible()
  })

  it('in a list can only be deleted together', async () => {
    await renderTree()
    await expand('service', 'snmp')
    expect(screen.getAllByText(MASK)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^(Delete|Reveal) service snmp community/ })).not.toBeInTheDocument()
    await click('Delete all values service snmp community')
    expect(ops()).toEqual([{ op: 'delete', path: ['service', 'snmp', 'community'] }])
    await click('Restore service snmp community')
    expect(ops()).toEqual([])
  })
})
