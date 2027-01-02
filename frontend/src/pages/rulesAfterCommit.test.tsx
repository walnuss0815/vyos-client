import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import PendingChangesBar from '../components/PendingChangesBar'
import { useCommitConfirm } from '../hooks/useSafeApply'
import { useConfirmWindowStore, type ConfirmWindow } from '../store/confirmWindow'
import { useLostChangeStore } from '../store/lostChange'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { applyChanges } from '../lib/queuedRows'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { server } from '../test/mocks/server'
import { fill, renderWithProviders } from '../test/testUtils'
import RulesetDetailPage from './firewall/RulesetDetailPage'
import Nat64Page from './nat/Nat64Page'
import Nat66Page from './nat/Nat66Page'
import SourceRulesPage from './nat/SourceRulesPage'
import StaticRulesPage from './nat/StaticRulesPage'
import PolicyRoutePage from './policy/PolicyRoutePage'
import RouteMapsPage from './policy/RouteMapsPage'

// A list shows the numbers from before the commit until the new ones are loaded.

const rules = (options: object, ...numbers: string[]) => ({
  rule: Object.fromEntries(numbers.map((number, i) => [number, { description: `rule ${'abc'[i]}`, ...options }])),
})
const NAT = { translation: { address: '192.0.2.1' } }
const CONFIG = {
  firewall: {
    ipv4: {
      forward: { filter: rules({ action: 'accept' }, '5', '10', '30') },
      input: { filter: rules({ action: 'accept' }, '5', '10', '30') },
    },
  },
  nat: { source: rules(NAT, '5', '10', '30'), static: rules(NAT, '5', '10', '30') },
  nat66: { source: rules(NAT, '5', '10', '30') },
  nat64: { source: rules({ source: { prefix: '64:ff9b::/96' }, disable: {} }, '5') },
  policy: {
    route: { LAN: rules({ set: { table: '100' } }, '5', '6', '30') },
    'route-map': { EXPORT: rules({ action: 'permit' }, '5', '6', '30') },
  },
}

/** What the router has, and how it answers when it is asked for it. */
let config: unknown
let answer: () => Promise<unknown> | undefined
let requests: number
/** Those for the whole configuration. */
let looks: number

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  useLostChangeStore.setState({ lost: null })
  sessionStorage.clear()
  localStorage.clear()
  config = CONFIG
  answer = () => undefined
  requests = 0
  looks = 0
  server.use(
    http.get('/api/config/tree', async ({ request }) => {
      requests++
      const path = new URL(request.url).searchParams.get('path')
      if (!path) looks++
      const data = path ? ((config as Record<string, unknown>)[path] ?? {}) : config
      try {
        await answer()
      } catch {
        return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
      }
      return HttpResponse.json({ data })
    }),
    http.post('/api/config/commit', () => {
      config = applyChanges(config, usePendingChangesStore.getState().changes)
      return HttpResponse.json({ pendingConfirm: false })
    }),
  )
})

/** Holds back all answers until the returned function is called. */
function holdBack() {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  answer = () => released
  return () => act(async () => release())
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => userEvent.click(button(name))
const queued = () => usePendingChangesStore.getState().changes
const isLocked = (element: HTMLElement) =>
  (element as HTMLButtonElement).disabled || element.getAttribute('aria-disabled') === 'true'
const numbers = () =>
  within(screen.getAllByRole('table')[0])
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)
const queueButton = () => within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' })
const description = () => within(screen.getByRole('dialog')).getByRole('textbox', { name: 'Description' })
const UNCONFIRMED = /^The last change is not confirmed yet/
const OUTDATED = /^The router has a newer configuration/

const firewallPage = (
  <Routes>
    <Route path="/firewall/:family/:kind/:id" element={<RulesetDetailPage />} />
  </Routes>
)
const policyRoutePage = (
  <Routes>
    <Route path="/policy/routes/:family/:name" element={<PolicyRoutePage />} />
  </Routes>
)

const lists = [
  { list: 'a ruleset', page: firewallPage, route: '/firewall/ipv4/base/forward', target: 'IPv4 ruleset forward rule' },
  { list: 'source NAT', page: <SourceRulesPage />, target: 'source NAT rule' },
  { list: 'static NAT', page: <StaticRulesPage />, target: 'static NAT rule' },
  { list: 'NAT66', page: <Nat66Page />, target: 'source NAT66 rule', change: 'Renumber source rules' },
  { list: 'NAT64', page: <Nat64Page />, target: 'NAT64 rule', before: ['5'], after: ['10'] },
  {
    list: 'a policy route',
    page: policyRoutePage,
    route: '/policy/routes/ipv4/LAN',
    target: 'IPv4 policy route LAN rule',
    change: 'Move up IPv4 policy route LAN rule 6',
    before: ['5', '6', '30'],
    after: ['2', '5', '30'],
  },
  {
    list: 'a route map',
    page: <RouteMapsPage />,
    target: 'route map EXPORT rule',
    change: 'Move up route map EXPORT rule 6',
    before: ['5', '6', '30'],
    after: ['2', '5', '30'],
  },
].map((list) => ({
  route: '/',
  change: 'Renumber rules',
  before: ['5', '10', '30'],
  after: ['10', '20', '30'],
  ...list,
}))

/** Opens the list, gives its rules new numbers and commits that. */
async function commitNewNumbers({ page, route, change, target, before }: (typeof lists)[number], held: () => void) {
  renderWithProviders(
    <>
      {page}
      <PendingChangesBar />
    </>,
    { route },
  )
  await screen.findByRole('button', { name: `Delete ${target} 5` })
  expect(numbers()).toEqual(before)
  await click(change)
  const dialog = screen.queryByRole('dialog')
  const anyway = screen.queryByRole('checkbox', { name: 'Renumber the rules anyway' })
  if (anyway) await userEvent.click(anyway)
  if (dialog) await userEvent.click(within(dialog).getByRole('button', { name: 'Queue changes' }))
  held()
  await click('Commit')
  await waitFor(() => expect(queued()).toEqual([]))
}

/** All buttons that change a rule of the list or add one. */
const ruleButtons = (target: string) => [
  ...screen.getAllByRole('button', { name: new RegExp(`^(Edit|Delete|Disable|Enable|Move up|Move down) ${target} `) }),
  ...screen.queryAllByRole('button', { name: /^(Add (source )?rule( to EXPORT)?|Renumber (source )?rules)$/ }),
]

describe.each(lists)('$list after a commit', (list) => {
  const { target, before, after } = list

  it('is locked until the new numbers are loaded', async () => {
    let release = async () => {}
    await commitNewNumbers(list, () => (release = holdBack()))

    expect(numbers()).toEqual(before)
    expect(screen.getAllByText(OUTDATED).length).toBeGreaterThan(0)
    expect(ruleButtons(target).filter((element) => !isLocked(element))).toEqual([])
    await click(`Delete ${target} ${before.at(-1)}`)
    await click(`Edit ${target} ${before.at(-1)}`)
    expect(queued()).toEqual([])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await release()
    await waitFor(() => expect(numbers()).toEqual(after))
    await waitFor(() => expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument())
    expect(isLocked(button(`Delete ${target} ${after[0]}`))).toBe(false)
    expect(isLocked(button(`Edit ${target} ${after[0]}`))).toBe(false)
  })

  it('stays locked if that fails, until it works', async () => {
    await commitNewNumbers(list, () => (answer = () => Promise.reject(new Error())))
    const retry = (await screen.findAllByRole('button', { name: 'Try again' }))[0]
    expect(numbers()).toEqual(before)
    expect(screen.getAllByText(OUTDATED).length).toBeGreaterThan(0)
    expect(ruleButtons(target).filter((element) => !isLocked(element))).toEqual([])

    answer = () => undefined
    await userEvent.click(retry)
    await waitFor(() => expect(numbers()).toEqual(after))
    await waitFor(() => expect(isLocked(button(`Delete ${target} ${after[0]}`))).toBe(false))
  })
})

describe.each([lists[0], lists[1], lists[6]])('a form of $list', ({ page, route, target }) => {
  it('that was open during a commit queues nothing anymore', async () => {
    const { queryClient } = renderWithProviders(page, { route })
    await userEvent.click(await screen.findByRole('button', { name: `Edit ${target} 5` }))
    await fill(description(), 'typed')
    const release = holdBack()
    act(() => invalidateConfigQueries(queryClient))
    for (const wait of [async () => {}, release]) {
      await wait()
      expect(queueButton()).toBeDisabled()
      await userEvent.type(description(), '{Enter}')
      expect(queued()).toEqual([])
      expect(screen.getByText(/changed after you opened this form/)).toBeInTheDocument()
    }
    expect(description()).toHaveValue('typed')
  })

  it('stays as it is during a refresh without a commit, like the list', async () => {
    const { queryClient } = renderWithProviders(page, { route })
    const edit = await screen.findByRole('button', { name: `Edit ${target} 5` })
    act(() => edit.focus())
    const release = holdBack()
    const before = requests
    act(() => void queryClient.refetchQueries({ queryKey: ['config-tree'] }))
    await waitFor(() => expect(requests).toBeGreaterThan(before))
    // Those write whole rules, also over what someone else has changed.
    const writesAll = (element: HTMLElement) => /^(Move|Renumber)/.test(element.ariaLabel ?? element.textContent ?? '')
    expect(ruleButtons(target).filter((element) => isLocked(element) !== writesAll(element))).toEqual([])
    expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument()
    expect(edit).toHaveFocus()

    await userEvent.click(edit)
    const field = description()
    await fill(field, 'typed')
    act(() => field.focus())
    await release()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(field).toHaveFocus()
    expect(field).toHaveValue('typed')
    await userEvent.click(queueButton())
    expect(queued()).toHaveLength(1)
  })
})

it('asks no longer about a rule whose number can be that of another one', async () => {
  const { queryClient } = renderWithProviders(firewallPage, { route: '/firewall/ipv4/base/input' })
  await userEvent.click(await screen.findByRole('button', { name: 'Delete IPv4 ruleset input rule 10' }))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  const release = holdBack()
  act(() => invalidateConfigQueries(queryClient))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await release()
  await waitFor(() => expect(isLocked(button('Delete IPv4 ruleset input rule 10'))).toBe(false))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('does not show what a first load brings that was sent before the commit', async () => {
  const release = holdBack()
  const { queryClient } = renderWithProviders(<SourceRulesPage />)
  await waitFor(() => expect(requests).toBeGreaterThan(0))
  config = { ...CONFIG, nat: { source: rules(NAT, '10', '20', '30') } }
  answer = () => undefined
  act(() => invalidateConfigQueries(queryClient))
  await screen.findByText('rule a')
  await release()
  expect(numbers()).toEqual(['10', '20', '30'])
})

describe.each([lists[0], lists[1], lists[6]])('$list', (list) => {
  const { page, route, target, change, before, after } = list

  it.each([
    ['VyOS does not answer in time', () => HttpResponse.json({ error: 'late' }, { status: 504 })],
    ['the answer is lost', () => HttpResponse.error()],
  ])('is not unlocked with old numbers after %s and the queue is discarded', async (_, fail) => {
    server.use(http.post('/api/config/commit', fail))
    renderWithProviders(
      <>
        {page}
        <PendingChangesBar />
      </>,
      { route },
    )
    await screen.findByRole('button', { name: `Delete ${target} 5` })
    await click(change)
    const dialog = screen.queryByRole('dialog')
    if (dialog) await userEvent.click(within(dialog).getByRole('button', { name: 'Queue changes' }))
    const loaded = requests
    await click('Commit')
    await screen.findByText(/^(late|Failed to apply changes\.)$/)
    // VyOS is still at it, so this one brings the old state.
    await waitFor(() => expect(requests).toBeGreaterThan(loaded))
    await waitFor(() => expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument())

    config = applyChanges(config, queued())
    const release = holdBack()
    await click('Discard all')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard all' }))
    expect(queued()).toEqual([])
    expect(numbers()).toEqual(before)
    expect(screen.getAllByText(OUTDATED).length).toBeGreaterThan(0)
    expect(ruleButtons(target).filter((element) => !isLocked(element))).toEqual([])
    await release()
    await waitFor(() => expect(numbers()).toEqual(after))
    await waitFor(() => expect(isLocked(button(`Delete ${target} ${after[0]}`))).toBe(false))
  })

  it('is locked at once if it was already being loaded again', async () => {
    const { queryClient } = renderWithProviders(page, { route })
    const remove = await screen.findByRole('button', { name: `Delete ${target} 5` })
    const release = holdBack()
    const loaded = requests
    act(() => void queryClient.refetchQueries({ queryKey: ['config-tree'] }))
    await waitFor(() => expect(requests).toBeGreaterThan(loaded))
    expect(isLocked(remove)).toBe(false)
    act(() => invalidateConfigQueries(queryClient))
    expect(isLocked(remove)).toBe(true)
    await release()
    await waitFor(() => expect(isLocked(remove)).toBe(false))
  })

  it('is locked until an import, a rollback or a restore is confirmed or undone', async () => {
    const { queryClient } = renderWithProviders(page, { route })
    const remove = await screen.findByRole('button', { name: `Delete ${target} 5` })
    const open = (window: Partial<ConfirmWindow>) =>
      act(() =>
        useConfirmWindowStore
          .getState()
          .open({ kind: 'commit', endsAt: Date.now() + 60_000, changes: [], alsoSave: false, owner: null, ...window }),
      )
    // The queue shows that one.
    open({ kind: 'commit' })
    expect(isLocked(remove)).toBe(false)
    for (const window of [{ kind: 'import' }, { kind: 'rollback' }, { kind: 'restore' }, { abandoned: true }] as const) {
      open(window)
      expect(ruleButtons(target).filter((element) => !isLocked(element))).toEqual([])
      expect(screen.getByText(UNCONFIRMED)).toBeInTheDocument()
    }
    act(() => {
      useConfirmWindowStore.getState().close()
      invalidateConfigQueries(queryClient)
    })
    expect(isLocked(remove)).toBe(true)
    await waitFor(() => expect(isLocked(remove)).toBe(false))
  })

  it('is locked when a change of the commit that is not confirmed leaves the queue', async () => {
    renderWithProviders(page, { route })
    const remove = await screen.findByRole('button', { name: `Delete ${target} 5` })
    const change = { id: 'kept', op: { op: 'set' as const, path: ['system', 'host-name'], value: 'r' }, label: 'host' }
    act(() => {
      usePendingChangesStore.setState({ changes: [change] })
      useConfirmWindowStore
        .getState()
        .open({ kind: 'commit', endsAt: Date.now() + 60_000, changes: [change], alsoSave: false, owner: null })
    })
    expect(isLocked(remove)).toBe(false)
    // As "Restore" in the Config Tree does: the numbers shown are not those of the commit anymore.
    act(() => usePendingChangesStore.setState({ changes: [] }))
    expect(ruleButtons(target).filter((element) => !isLocked(element))).toEqual([])
    expect(screen.getByText(UNCONFIRMED)).toBeInTheDocument()
  })
})

describe('a change that VyOS can still be working on', () => {
  const STILL_BUSY = /^The router may still be applying your last change.*Don't reload the page/
  const target = 'source NAT rule'

  function Import() {
    const confirm = useCommitConfirm()
    const run = () => confirm.apply(Promise.reject(new TypeError('Failed to fetch')), 60, { kind: 'import', changes: [], alsoSave: false })
    return <button onClick={() => void run().catch(() => {})}>Import</button>
  }
  const show = () =>
    renderWithProviders(
      <>
        <SourceRulesPage />
        <Import />
        <PendingChangesBar />
      </>,
    )

  it('keeps the rules locked after "Discard all" until it is there', async () => {
    server.use(http.post('/api/config/commit', () => HttpResponse.json({ error: 'late' }, { status: 504 })))
    show()
    await screen.findByRole('button', { name: `Delete ${target} 5` })
    await click('Renumber rules')
    await userEvent.click(queueButton())
    await click('Commit')
    await screen.findByText('late')
    const after = applyChanges(config, queued())
    await click('Discard all')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard all' }))

    // The first answers still have the old numbers.
    expect(await screen.findByText(STILL_BUSY)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument())
    expect(ruleButtons(target).filter((element) => !isLocked(element))).toEqual([])
    config = after
    await waitFor(() => expect(numbers()).toEqual(['10', '20', '30']))
    await waitFor(() => expect(isLocked(button(`Delete ${target} 10`))).toBe(false))
    expect(screen.queryByText(STILL_BUSY)).not.toBeInTheDocument()
  })

  it('is loaded again after an import without an answer, until it is there', async () => {
    show()
    const remove = await screen.findByRole('button', { name: `Delete ${target} 5` })
    await click('Import')
    expect(await screen.findByText(STILL_BUSY)).toBeInTheDocument()
    expect(isLocked(remove)).toBe(true)
    await waitFor(() => expect(looks).toBe(1))
    config = { ...CONFIG, nat: { source: rules(NAT, '7', '8', '9') } }
    await waitFor(() => expect(numbers()).toEqual(['7', '8', '9']))
    await waitFor(() => expect(screen.queryByText(STILL_BUSY)).not.toBeInTheDocument())
  })

  it('shows at once what an import without an answer has changed, but stays locked', async () => {
    show()
    await screen.findByRole('button', { name: `Delete ${target} 5` })
    await click('Import')
    await waitFor(() => expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument())
    config = { ...CONFIG, nat: { source: rules(NAT, '7', '8', '9') } }
    await waitFor(() => expect(numbers()).toEqual(['7', '8', '9']))
    expect(isLocked(button(`Delete ${target} 7`))).toBe(true)
  })

  it('unlocks the rules if nothing has changed once VyOS must be done', async () => {
    show()
    const remove = await screen.findByRole('button', { name: `Delete ${target} 5` })
    act(() => useLostChangeStore.getState().wait({ until: Date.now() + 1000, changes: [] }))
    expect(isLocked(remove)).toBe(true)
    await waitFor(() => expect(isLocked(remove)).toBe(false))
  })
})

it('does not load anything again when a rejected commit is discarded', async () => {
  server.use(http.post('/api/config/commit', () => HttpResponse.json({ error: 'invalid' }, { status: 422 })))
  renderWithProviders(
    <>
      <SourceRulesPage />
      <PendingChangesBar />
    </>,
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Delete source NAT rule 5' }))
  const loaded = requests
  await click('Commit')
  await screen.findByText('invalid')
  await click('Discard all')
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard all' }))
  expect(queued()).toEqual([])
  expect(requests).toBe(loaded)
})
