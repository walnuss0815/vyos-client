import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DefaultsPage from './DefaultsPage'

const PKI = { x509: { default: { country: 'GB', organization: 'VyOS' } } }
const field = (name: string) => screen.getByRole('textbox', { name })
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: PKI })))
})

describe('DefaultsPage', () => {
  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DefaultsPage />)
    expect(await screen.findByText(/failed to load pki configuration/i)).toBeInTheDocument()
  })

  it('changes and clears defaults', async () => {
    renderWithProviders(<DefaultsPage />)
    await screen.findByDisplayValue('GB')
    await fill(field('Country'), 'Germany')
    await userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))
    expect(field('Country')).toHaveAccessibleDescription(/two letters/)
    expect(queuedOps()).toEqual([])

    await fill(field('Country'), 'DE')
    await userEvent.clear(field('Organization'))
    await userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['pki', 'x509', 'default', 'country'], value: 'DE' },
      { op: 'delete', path: ['pki', 'x509', 'default', 'organization'] },
    ])
    expect(screen.getByText('Changes queued')).toBeInTheDocument()
  })
})
