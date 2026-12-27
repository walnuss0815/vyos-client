import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import SetCommandsPage from './SetCommandsPage'

const TEXT = "set system host-name 'test-router'\n"

it('copies and downloads the commands', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:mock-url')
  URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()
  const user = userEvent.setup()
  renderWithProviders(<SetCommandsPage />)
  expect(screen.getByRole('button', { name: 'Copy' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()

  expect(await screen.findByRole('region', { name: 'Set commands' })).toHaveTextContent(TEXT.trim())
  await user.click(screen.getByRole('button', { name: 'Copy' }))
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await navigator.clipboard.readText()).toBe(TEXT)

  await user.click(screen.getByRole('button', { name: 'Download' }))
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)
})

it('shows an error if the commands cannot be loaded', async () => {
  server.use(http.get('/api/config/set-commands', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<SetCommandsPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the set commands.')
})
