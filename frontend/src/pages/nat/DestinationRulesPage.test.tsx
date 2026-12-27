import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DestinationRulesPage from './DestinationRulesPage'

// What both kinds of rules have in common is tested in SourceRulesPage.test.tsx.

const NAT = {
  destination: {
    rule: {
      '10': {
        description: 'Web server',
        'inbound-interface': { name: 'eth0' },
        destination: { port: '80' },
        protocol: 'tcp',
        translation: { address: '192.168.0.100' },
      },
    },
  },
}

const rulePath = (number: string, ...rest: string[]) => ['nat', 'destination', 'rule', number, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: NAT })))
})

it('lists the destination rules', async () => {
  renderWithProviders(<DestinationRulesPage />)
  expect(await screen.findByRole('row', { name: /10 Web server eth0 any :80 192\.168\.0\.100/ })).toBeInTheDocument()
})

it('adds a rule that redirects to the router', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await screen.findByText('Web server')
  await user.click(screen.getByRole('button', { name: 'Add rule' }))
  await fill(choice('Inbound interface'), 'eth0')
  await fill(choice('Protocol'), 'tcp')
  await fill(field('Redirect to router port'), '22')
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))

  expect(queuedOps()).toEqual([
    { op: 'set', path: rulePath('20', 'protocol'), value: 'tcp' },
    { op: 'set', path: rulePath('20', 'translation', 'redirect', 'port'), value: '22' },
    { op: 'set', path: rulePath('20', 'inbound-interface', 'name'), value: 'eth0' },
  ])
  expect(screen.getByText('redirect :22')).toBeInTheDocument()
})

it('does not offer masquerade', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await screen.findByText('Web server')
  await user.click(screen.getByRole('button', { name: 'Add rule' }))
  await fill(choice('Translation address'), 'masquerade')
  expect(screen.queryByRole('option')).not.toBeInTheDocument()
  expect(screen.getByText(/enter an address, a range or a prefix/i)).toBeInTheDocument()
})

it('deletes a rule', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await user.click(await screen.findByRole('button', { name: 'Delete destination NAT rule 10' }))
  expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('10') }])
})
