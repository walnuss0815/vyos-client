import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { asString, child, entriesOf, isFlagPresent } from '../lib/configTree'
import { queuedConfig } from '../lib/queuedRows'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { renderWithProviders } from '../test/testUtils'
import AreaLayout from './AreaLayout'
import EntryDrawer from './EntryDrawer'
import EntryList from './EntryList'

interface User {
  name: string
  note: string
  disabled: boolean
}
type Props = Partial<Parameters<typeof EntryList<User>>[0]>

const path = (name: string) => ['users', name]
const parse = (tree: unknown): User[] =>
  entriesOf(tree).map(([name, node]) => ({
    name,
    note: asString(child(node, 'note')) ?? '',
    disabled: isFlagPresent(node, 'disable'),
  }))

function List({ tree, ...props }: Props & { tree: object }) {
  const changes = usePendingChangesStore((s) => s.changes)
  const rows = queuedConfig({ root: ['users'], tree, changes }).rows(parse, ({ name }) => path(name))
  return (
    <EntryList
      title="Users"
      noun="user"
      area="VPN"
      rows={rows}
      path={path}
      columns={[{ label: 'Name', render: ({ name }) => name }]}
      form={(user, onClose) => (
        <EntryDrawer
          noun="user"
          area="VPN"
          entry={user}
          blank={{ name: '', note: '', disabled: false }}
          rows={rows}
          toOps={(_, { name }) => [{ op: 'set', path: path(name) }]}
          onClose={onClose}
        >
          {() => null}
        </EntryDrawer>
      )}
      {...props}
    />
  )
}

function open(tree: object, props: Props = {}) {
  renderWithProviders(
    <Routes>
      <Route element={<AreaLayout title="Area" />}>
        <Route index element={<List tree={tree} {...props} />} />
      </Route>
    </Routes>,
  )
}

const header = () => within(screen.getByRole('banner'))
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => userEvent.click(button(name))
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)

beforeEach(() => usePendingChangesStore.setState({ changes: [] }))

it('has its add button at the section, and below the empty list', () => {
  open({})
  expect(screen.getByRole('table')).toHaveTextContent('No users yet.')
  expect(screen.getAllByRole('button', { name: 'Add user' })).toHaveLength(2)
  expect(header().queryByRole('button')).not.toBeInTheDocument()
})

it.each<[string, Props]>([
  ['the main list', { main: true }],
  ['the only content', { title: undefined }],
])('has its add button in the header of the page if it is %s', (_, props) => {
  open({ alice: {} }, props)
  expect(header().getByRole('button', { name: 'Add user' })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Add user' })).toHaveLength(1)
  expect(screen.queryAllByRole('region', { name: 'Users' })).toHaveLength(props.main ? 1 : 0)
})

it('gives the focus to the other add button after the first entry', async () => {
  open({}, { main: true })
  await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Add user' }))
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus())
  await userEvent.keyboard('alice{Enter}')
  expect(screen.getByRole('table')).toHaveTextContent('alice')
  expect(header().getByRole('button', { name: 'Add user' })).toHaveFocus()
})

it('has no button to disable rows unless they can be disabled', () => {
  open({ alice: {} })
  expect(screen.queryByRole('button', { name: /Disable/ })).not.toBeInTheDocument()
})

it('asks before enabling only if there is a warning for that', async () => {
  open(
    { carol: { disable: {} }, dave: { disable: {} } },
    {
      isDisabled: ({ disabled }) => disabled,
      disableWarning: () => 'You lose access.',
      enableWarning: ({ name }) => (name === 'dave' ? 'It blocks you.' : undefined),
    },
  )
  await click('Enable VPN user carol')
  expect(queuedOps()).toEqual([{ op: 'delete', path: ['users', 'carol', 'disable'] }])
  await click('Enable VPN user dave')
  expect(screen.getByRole('dialog', { name: 'Enable VPN user dave?' })).toHaveTextContent('It blocks you.')
  expect(queuedOps()).toHaveLength(1)
  await click('Enable')
  expect(queuedOps()[1]).toEqual({ op: 'delete', path: ['users', 'dave', 'disable'] })
})

it('asks before a new row is enabled, but not before it is disabled', async () => {
  queueChanges(
    [
      { op: 'set', path: ['users', 'erin'] },
      { op: 'set', path: ['users', 'erin', 'disable'] },
      { op: 'set', path: ['users', 'finn'] },
    ],
    { kind: 'new', text: 'VPN users' },
  )
  open({}, { isDisabled: ({ disabled }) => disabled, disableWarning: () => 'You lose access.', enableWarning: () => 'It blocks you.' })
  await click('Disable VPN user finn')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await click('Enable VPN user erin')
  expect(screen.getByRole('dialog', { name: 'Enable VPN user erin?' })).toHaveTextContent('It blocks you.')
})

it('disables and enables rows, and asks first if there is a warning', async () => {
  open(
    { alice: {}, bob: {}, carol: { shutdown: {} } },
    {
      isDisabled: ({ name, disabled }) => disabled || name === 'carol',
      disableOption: 'shutdown',
      disableWarning: ({ name }) => (name === 'bob' ? 'You lose access.' : undefined),
    },
  )
  expect(screen.getAllByText('Disabled')).toHaveLength(1)
  await click('Enable VPN user carol')
  await click('Disable VPN user alice')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await click('Disable VPN user bob')
  expect(screen.getByRole('dialog', { name: 'Disable VPN user bob?' })).toHaveTextContent('You lose access.')
  await waitFor(() => expect(button('Cancel')).toHaveFocus())
  await userEvent.keyboard('{Enter}')
  expect(button('Disable VPN user bob')).toHaveFocus()
  expect(queuedOps()).toEqual([
    { op: 'delete', path: ['users', 'carol', 'shutdown'] },
    { op: 'set', path: ['users', 'alice', 'shutdown'] },
  ])

  await click('Disable VPN user bob')
  await click('Disable')
  expect(queuedOps()).toHaveLength(3)
  expect(queuedOps()[2]).toEqual({ op: 'set', path: ['users', 'bob', 'shutdown'] })
})

it('does not guess between several buttons with the same name', async () => {
  renderWithProviders(
    <main id="content" tabIndex={-1}>
      <List tree={{ alice: {} }} title="Others" rows={[]} />
      <List tree={{}} />
    </main>,
  )
  const section = within(screen.getByRole('region', { name: 'Users' }))
  await userEvent.click(within(section.getByRole('table')).getByRole('button', { name: 'Add user' }))
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus())
  await userEvent.keyboard('bob{Enter}')
  expect(section.getByRole('table')).toHaveTextContent('bob')
  expect(screen.getByRole('main')).toHaveFocus()
})
