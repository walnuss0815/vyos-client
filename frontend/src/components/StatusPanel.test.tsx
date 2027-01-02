import { useQuery } from '@tanstack/react-query'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { ApiError } from '../lib/api'
import { renderWithProviders } from '../test/testUtils'
import StatusPanel from './StatusPanel'

function Panel({ load, notRunning }: { load: () => Promise<string>; notRunning?: string }) {
  const query = useQuery({ queryKey: ['status'], queryFn: load, enabled: !notRunning })
  return (
    <StatusPanel query={query} error="Failed to load the status." notRunning={notRunning}>
      {(state) => <p>state: {state}</p>}
    </StatusPanel>
  )
}

it('shows the state and refreshes it', async () => {
  const load = vi.fn().mockResolvedValueOnce('BACKUP').mockResolvedValueOnce('MASTER')
  renderWithProviders(<Panel load={load} />)
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  expect(await screen.findByText('state: BACKUP')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('state: MASTER')).toBeInTheDocument()
})

it('keeps the last state when a refresh fails', async () => {
  const load = vi.fn().mockResolvedValueOnce('MASTER').mockRejectedValueOnce(new Error('unreachable'))
  renderWithProviders(<Panel load={load} />)
  await screen.findByText('state: MASTER')
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('Failed to load the status.')).toBeInTheDocument()
  expect(screen.getByText('state: MASTER')).toBeInTheDocument()
})

it('says why there is nothing to show, without a request', () => {
  const load = vi.fn()
  renderWithProviders(<Panel load={load} notRunning="It is off." />)
  expect(screen.getByText('Not running')).toBeInTheDocument()
  expect(screen.getByText('It is off.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeInTheDocument()
  expect(load).not.toHaveBeenCalled()
})

it('shows a service that is not configured as a state, not as an error', async () => {
  const load = vi.fn().mockResolvedValueOnce('MASTER').mockRejectedValueOnce(new ApiError(404, 'not configured'))
  renderWithProviders(<Panel load={load} />)
  await screen.findByText('state: MASTER')
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('Not configured')).toBeInTheDocument()
  expect(screen.queryByText('state: MASTER')).not.toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('prefers the reason of the page if VyOS says that the service is not configured', async () => {
  const load = vi.fn().mockRejectedValue(new ApiError(404, 'not configured'))
  const { rerender } = renderWithProviders(<Panel load={load} />)
  await screen.findByText('Not configured')
  rerender(<Panel load={load} notRunning="It is off." />)
  expect(screen.getByText('It is off.')).toBeInTheDocument()
  expect(screen.queryByText('Not configured')).not.toBeInTheDocument()
})

it('leaves the refresh to the page with noRefresh', async () => {
  function PanelOfPage() {
    const query = useQuery({ queryKey: ['status'], queryFn: async () => 'MASTER' })
    return (
      <StatusPanel query={query} error="Failed to load the status." noRefresh>
        {(state) => state}
      </StatusPanel>
    )
  }
  renderWithProviders(<PanelOfPage />)
  expect(await screen.findByText('MASTER')).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
