import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import { pendingValue, usePendingChangesStore } from '../../store/pendingChanges'
import { useContainerImageUpdateChecksStore } from '../../store/containerImageUpdateChecks'
import ContainerImageUpdateCheck from './ContainerImageUpdateCheck'

const DISABLED = { enabled: false, currentTag: '', recognized: false, latestTag: '', updateAvailable: false, newImageRef: '' }

const UP_TO_DATE = {
  enabled: true,
  currentTag: '1.25.3',
  recognized: true,
  latestTag: '',
  updateAvailable: false,
  newImageRef: '',
}

const UNRECOGNIZED = {
  enabled: true,
  currentTag: 'latest',
  recognized: false,
  latestTag: '',
  updateAvailable: false,
  newImageRef: '',
}

const UPDATE_AVAILABLE = {
  enabled: true,
  currentTag: '1.25.3',
  recognized: true,
  latestTag: '1.26.0',
  updateAvailable: true,
  newImageRef: 'nginx:1.26.0',
}

/** The container as its page shows it, with the queue applied. */
function Web() {
  const image = usePendingChangesStore((s) => pendingValue(s.changes, ['container', 'name', 'web', 'image'], 'nginx:1.25.3'))
  const queued = image === 'nginx:1.25.3' ? undefined : 'changed'
  return <ContainerImageUpdateCheck container={{ name: 'web', image, queued }} isOwn={false} />
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  localStorage.clear()
  useContainerImageUpdateChecksStore.setState({ checks: {} })
})

describe('ContainerImageUpdateCheck', () => {
  it('ignores an answer from a time when the checks were off, and says so if they still are', async () => {
    useContainerImageUpdateChecksStore.getState().setCheck('web', 'nginx:1.25.3', DISABLED)
    server.use(http.post('/api/container/images/check-update', () => HttpResponse.json(DISABLED)))
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    expect(await screen.findByText('Update checks are off.')).toBeInTheDocument()
    expect(screen.getByText('Not checked for a newer version yet.')).toBeInTheDocument()
  })

  it('shows an up-to-date message when there is no newer matching tag', async () => {
    server.use(http.post('/api/container/images/check-update', () => HttpResponse.json(UP_TO_DATE)))
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    expect(await screen.findByText(/up to date/i)).toBeInTheDocument()
  })

  it('shows a message when the tag is not recognized', async () => {
    server.use(http.post('/api/container/images/check-update', () => HttpResponse.json(UNRECOGNIZED)))
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:latest' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    expect(await screen.findByText(/is not a version number/i)).toBeInTheDocument()
  })

  it('shows an error message when the check fails', async () => {
    server.use(http.post('/api/container/images/check-update', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    expect(await screen.findByText('unreachable')).toBeInTheDocument()
  })

  it('warns about a major version change only when the backend flags it', async () => {
    server.use(
      http.post('/api/container/images/check-update', () =>
        HttpResponse.json({ ...UPDATE_AVAILABLE, latestTag: '2.0.0', newImageRef: 'nginx:2.0.0', majorUpdate: true }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    expect(await screen.findByText(/new major version/i)).toBeInTheDocument()
  })

  it('shows no major version warning for an ordinary update', async () => {
    server.use(http.post('/api/container/images/check-update', () => HttpResponse.json(UPDATE_AVAILABLE)))
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    await screen.findByText(/update available/i)
    expect(screen.queryByText(/new major version/i)).not.toBeInTheDocument()
  })

  it('pulls the new image after asking, and queues it', async () => {
    let pulled: unknown
    server.use(
      http.post('/api/container/images/check-update', () => HttpResponse.json(UPDATE_AVAILABLE)),
      http.post('/api/container/images', async ({ request }) => {
        pulled = await request.json()
        return HttpResponse.json({ message: 'pulled' })
      }),
    )
    renderWithProviders(<Web />)
    await userEvent.click(screen.getByRole('button', { name: 'Check for update' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Upgrade to 1.26.0' }))
    expect(pulled).toBeUndefined()
    await userEvent.click(screen.getByRole('button', { name: 'Pull and queue' }))

    expect(await screen.findByText(/^This image is queued/)).toHaveTextContent(/unless you keep the change in time/)
    expect(pulled).toEqual({ name: 'nginx:1.26.0' })
    const { changes, clear } = usePendingChangesStore.getState()
    expect(changes.map((c) => c.op)).toEqual([
      { op: 'set', path: ['container', 'name', 'web', 'image'], value: 'nginx:1.26.0' },
    ])
    expect(changes[0].summary).toEqual({ kind: 'changed', text: 'container web: image nginx:1.26.0' })
    expect(screen.queryByText(/update available/i)).not.toBeInTheDocument()

    // The note is about the queue, so it goes with it.
    act(() => clear())
    expect(screen.queryByText(/^This image is queued/)).not.toBeInTheDocument()
    expect(screen.getByText(/update available/i)).toBeInTheDocument()
  })

  it('shows an error message when the pull fails, without queuing anything', async () => {
    server.use(
      http.post('/api/container/images/check-update', () => HttpResponse.json(UPDATE_AVAILABLE)),
      http.post('/api/container/images', () => HttpResponse.json({ error: 'no space left on device' }, { status: 502 })),
    )
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    await user.click(await screen.findByRole('button', { name: 'Upgrade to 1.26.0' }))
    await user.click(screen.getByRole('button', { name: 'Pull and queue' }))
    expect(await screen.findByText(/no space left on device/i)).toBeInTheDocument()

    const { changes } = usePendingChangesStore.getState()
    expect(changes).toHaveLength(0)
  })

  it('shows a previously cached result on mount, without needing to click Check for update', () => {
    useContainerImageUpdateChecksStore.getState().setCheck('web', 'nginx:1.25.3', UPDATE_AVAILABLE)
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    expect(screen.getByText(/update available/i)).toBeInTheDocument()
    expect(screen.getByText(/checked at/i)).toBeInTheDocument()
  })

  it('ignores a cached result that was checked against a different image', () => {
    useContainerImageUpdateChecksStore.getState().setCheck('web', 'nginx:1.25.3', UPDATE_AVAILABLE)
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.26.0' }} isOwn={false} />)

    expect(screen.getByRole('button', { name: 'Check for update' })).toBeInTheDocument()
    expect(screen.queryByText(/update available/i)).not.toBeInTheDocument()
  })

  it('lets a cached result be replaced with a fresh check via Check again', async () => {
    useContainerImageUpdateChecksStore.getState().setCheck('web', 'nginx:1.25.3', UPDATE_AVAILABLE)
    server.use(http.post('/api/container/images/check-update', () => HttpResponse.json(UP_TO_DATE)))
    const user = userEvent.setup()
    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    expect(screen.getByText(/update available/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Check again' }))

    expect(await screen.findByText(/up to date/i)).toBeInTheDocument()
    expect(useContainerImageUpdateChecksStore.getState().checks.web.result).toEqual(UP_TO_DATE)
  })

  it('persists a fresh check result so it survives a remount', async () => {
    server.use(http.post('/api/container/images/check-update', () => HttpResponse.json(UPDATE_AVAILABLE)))
    const user = userEvent.setup()
    const { unmount } = renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)

    await user.click(screen.getByRole('button', { name: 'Check for update' }))
    await screen.findByText(/update available/i)
    unmount()

    renderWithProviders(<ContainerImageUpdateCheck container={{ name: 'web', image: 'nginx:1.25.3' }} isOwn={false} />)
    expect(screen.getByText(/update available/i)).toBeInTheDocument()
  })
})
