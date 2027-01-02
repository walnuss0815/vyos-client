import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { loginPath } from '../../lib/systemLoginForm'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import LoginOptionsPage from './LoginOptionsPage'

const SYSTEM = {
  login: {
    banner: { 'pre-login': 'one\\ntwo' },
    'operator-group': { helpdesk: { 'command-policy': { allow: 'show log' } } },
    user: { bob: { operator: { group: 'helpdesk' } } },
  },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
})

async function open() {
  renderWithProviders(<LoginOptionsPage />)
  await screen.findByRole('form', { name: 'Login settings' })
}

it('changes banners and limits', async () => {
  await open()
  expect(field('Before the login')).toHaveValue('one\ntwo')
  await fill(field('After the login'), 'It\'s me')
  expect(field('After the login')).toHaveAccessibleDescription(/quotes/)
  await fill(field('After the login'), 'Hello\nyou')
  await fill(field('Sessions at the same time'), '5')
  await click('Queue changes')
  expect(field('Sign out after (seconds)')).toHaveAccessibleDescription('Enter the seconds too.')
  await fill(field('Sign out after (seconds)'), '600')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: loginPath('timeout'), value: '600' },
    { op: 'set', path: loginPath('max-login-session'), value: '5' },
    { op: 'set', path: loginPath('banner', 'post-login'), value: 'Hello\\nyou' },
  ])
})

it('adds a group, and says why VyOS rejects the deletion of one that is used', async () => {
  await open()
  await click('Add operator group')
  const drawer = within(screen.getByRole('dialog'))
  await fill(drawer.getByRole('textbox', { name: 'Name' }), 'net')
  await userEvent.type(drawer.getByRole('combobox', { name: 'Allowed commands' }), 'show ip{Enter}')
  await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([
    { op: 'set', path: loginPath('operator-group', 'net', 'command-policy', 'allow'), value: 'show ip', additive: true },
  ])

  await click('Delete operator group helpdesk')
  expect(screen.getByText(/User bob belongs to the operator group helpdesk/)).toBeInTheDocument()
})

it('has no operator groups on a router without them', async () => {
  routerHas(['system login timeout'])
  await open()
  expect(field('Sign out after (seconds)')).toBeInTheDocument()
  expect(screen.queryByText('Operator groups')).not.toBeInTheDocument()
  expect(screen.queryByText('Banners')).not.toBeInTheDocument()
})
