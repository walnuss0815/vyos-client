import { useQuery } from '@tanstack/react-query'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import LoadState from './LoadState'

function Things({ load }: { load: () => Promise<string> }) {
  const { data, isError } = useQuery({ queryKey: ['things'], queryFn: load })
  return (
    <LoadState loaded={data !== undefined} isError={isError} error="Failed to load things.">
      <p>{data}</p>
    </LoadState>
  )
}

describe('LoadState', () => {
  it('shows a loader, then the content', async () => {
    renderWithProviders(<Things load={async () => 'content'} />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()

    expect(await screen.findByText('content')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows the error, and the content after trying again', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => 'content').mockRejectedValueOnce(new Error('unreachable'))
    renderWithProviders(<Things load={load} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load things.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('content')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps the content below the error if only a refresh fails', async () => {
    const queryClient = createTestQueryClient()
    const load = vi.fn<() => Promise<string>>().mockResolvedValueOnce('content').mockRejectedValue(new Error('unreachable'))
    renderWithProviders(<Things load={load} />, { queryClient })
    const content = await screen.findByText('content')

    await queryClient.refetchQueries()
    const alert = await screen.findByRole('alert')
    expect(content).toBeInTheDocument()
    expect(alert.compareDocumentPosition(content)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})
