import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import SystemLayout from './SystemLayout'

const open = (selfUpgradeEnabled: boolean, route: string) => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '1.5', selfUpgradeEnabled })))
  return renderWithProviders(<SystemLayout />, { route })
}

it('has the Upgrades tab only if self-upgrade is on', async () => {
  const { queryClient, unmount } = open(true, '/system/general')
  expect(await screen.findByRole('link', { name: 'Upgrades' })).toBeInTheDocument()
  unmount()
  queryClient.clear()

  const off = open(false, '/system/general')
  await expect.poll(() => off.queryClient.getQueryState(['system-info'])?.status).toBe('success')
  expect(screen.getByRole('link', { name: 'General' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Upgrades/ })).not.toBeInTheDocument()
})

it('has no page for upgrades if self-upgrade is off', async () => {
  open(false, '/system/upgrades')
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'General' })).not.toBeInTheDocument()
})
