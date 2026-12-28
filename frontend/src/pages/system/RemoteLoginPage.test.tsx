import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { loginPath } from '../../lib/systemLoginForm'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import RemoteLoginPage from './RemoteLoginPage'

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const form = (name: string) => within(screen.getByRole('form', { name: `${name} settings` }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

async function open(login: unknown) {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { login } })))
  renderWithProviders(<RemoteLoginPage />)
  await screen.findByRole('group', { name: 'RADIUS' })
}

it('switches RADIUS on with a server', async () => {
  await open({})
  await click('Switch on RADIUS')
  await userEvent.click(form('RADIUS').getByRole('button', { name: 'Queue changes' }))
  expect(form('RADIUS').getByText('Add a server.')).toBeInTheDocument()

  await userEvent.click(form('RADIUS').getByRole('button', { name: 'Add RADIUS server' }))
  await fill(form('RADIUS').getByRole('textbox', { name: 'Address' }), '2001:db8::9')
  await fill(form('RADIUS').getByLabelText(/^Key/), 'secret')
  await userEvent.click(form('RADIUS').getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([{ op: 'set', path: loginPath('radius', 'server', '2001:db8::9', 'key'), value: 'secret' }])
})

it('warns that mandatory can lock out the users of the router', async () => {
  await open({ tacacs: { server: { '192.0.2.8': { key: '••••••••' } } } })
  expect(screen.queryByText(/can't sign in with SSH or at the console any more/)).not.toBeInTheDocument()
  const tacacs = form('TACACS+')
  await userEvent.selectOptions(tacacs.getByRole('combobox', { name: 'If the server refuses a login' }), 'mandatory')
  expect(screen.getByText(/Use Safe apply, and try to sign in/)).toBeInTheDocument()
  await userEvent.click(tacacs.getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([{ op: 'set', path: loginPath('tacacs', 'security-mode'), value: 'mandatory' }])
})

it('says that VyOS rejects both together', async () => {
  await open({ radius: { server: { '192.0.2.9': { key: 'x' } } }, tacacs: { server: { '192.0.2.8': { key: 'x' } } } })
  expect(screen.getByText(/either RADIUS or TACACS\+/)).toBeInTheDocument()
})
