import { useQuery } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import LoadError from './LoadError'

function Harness({ failing, working }: { failing: () => Promise<string>; working: () => Promise<string> }) {
  const failingQuery = useQuery({ queryKey: ['failing'], queryFn: failing, initialData: 'old', staleTime: 0 })
  const workingQuery = useQuery({ queryKey: ['working'], queryFn: working })
  return (
    <>
      <p>{workingQuery.data}</p>
      <p>{failingQuery.data}</p>
      {failingQuery.isError && <LoadError>Failed to load things.</LoadError>}
    </>
  )
}

describe('LoadError', () => {
  it('refetches only the failed queries and keeps the focus meanwhile', async () => {
    const user = userEvent.setup()
    let finish: (value: string) => void = () => {}
    const failing = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('unreachable'))
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    const working = vi.fn(async () => 'fine')
    renderWithProviders(<Harness failing={failing} working={working} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load things.')
    await screen.findByText('fine')
    const button = screen.getByRole('button', { name: 'Try again' })
    expect(button).toBeEnabled()

    await user.click(button)
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'))
    finish('new')

    expect(await screen.findByText('new')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(failing).toHaveBeenCalledTimes(2)
    expect(working).toHaveBeenCalledTimes(1)
  })
})
