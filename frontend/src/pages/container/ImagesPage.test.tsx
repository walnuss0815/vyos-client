import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ImagesPage from './ImagesPage'

const image = (id: string, tag: string, containers = 0) => ({
  id: id.repeat(64),
  tags: [tag],
  sizeBytes: 4194304,
  containers,
  createdAt: 1700000000,
})
const NGINX = image('a', 'docker.io/library/nginx:1.25')
const REDIS = image('b', 'docker.io/library/redis:7')
const OTHER = image('c', 'quay.io/other/app:1', 1)

let images: (typeof NGINX)[]
const deleted = vi.fn()

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const usedBy = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[4].textContent)

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  deleted.mockClear()
  images = [NGINX, REDIS, OTHER]
  server.use(
    http.get('/api/config/tree', () => HttpResponse.json({ data: { name: { web: { image: 'nginx:1.25' } } } })),
    http.get('/api/container/images', () => HttpResponse.json({ images })),
    http.delete('/api/container/images', ({ request }) => {
      const id = new URL(request.url).searchParams.get('name')
      deleted(id)
      images = images.filter((other) => other.id !== id)
      return HttpResponse.json({ message: '' })
    }),
  )
})

describe('ImagesPage', () => {
  it('lists the images and who uses them', async () => {
    renderWithProviders(<ImagesPage />)
    await screen.findByText('No container uses 1 of the images.')
    expect(screen.getByText('aaaaaaaaaaaa')).toBeInTheDocument()
    expect(screen.getAllByText('4.00 MB')).toHaveLength(3)
    expect(usedBy()).toEqual(['web', '', '1 container'])
  })

  it('links to each container that uses an image', async () => {
    server.use(
      http.get('/api/config/tree', () =>
        HttpResponse.json({ data: { name: { web: { image: 'nginx:1.25' }, proxy: { image: 'nginx:1.25' } } } }),
      ),
    )
    renderWithProviders(<ImagesPage />)
    expect(await screen.findByRole('link', { name: 'web' })).toHaveAttribute('href', '/container/containers/web')
    expect(screen.getByRole('link', { name: 'proxy' })).toHaveAttribute('href', '/container/containers/proxy')
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })

  it('shows an error message when the list fails', async () => {
    server.use(http.get('/api/container/images', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<ImagesPage />)
    expect(await screen.findByText(/failed to load container images/i)).toBeInTheDocument()
  })

  // All images used to count as unused until the configuration was there.
  it('calls no image unused while the configuration is loading or failed', async () => {
    let answer: (response: Response) => void = () => {}
    server.use(http.get('/api/config/tree', () => new Promise<Response>((resolve) => (answer = resolve))))
    renderWithProviders(<ImagesPage />)
    await screen.findByText('docker.io/library/redis:7')
    expect(screen.queryByRole('button', { name: 'Clean up' })).not.toBeInTheDocument()
    expect(usedBy()).toEqual(['unknown', 'unknown', '1 container'])

    act(() => answer(HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    expect(await screen.findByText(/can't tell which images are unused/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clean up' })).not.toBeInTheDocument()
    await click('Delete image docker.io/library/redis:7')
    expect(screen.getByRole('dialog')).toHaveTextContent(/not known whether a container needs it/)
  })

  it('counts what a container needs before or after the commit as used', async () => {
    queueChanges([{ op: 'set', path: ['container', 'name', 'web', 'image'], value: 'redis:7' }], {
      kind: 'changed',
      text: 'container web',
    })
    renderWithProviders(<ImagesPage />)
    await waitFor(() => expect(usedBy()).toEqual(['web', 'web', '1 container']))
    expect(screen.queryByRole('button', { name: 'Clean up' })).not.toBeInTheDocument()
  })

  it('keeps the image of a container that is queued for deletion', async () => {
    queueChanges([{ op: 'delete', path: ['container', 'name', 'web'] }], { kind: 'deleted', text: 'container web' })
    renderWithProviders(<ImagesPage />)
    await waitFor(() => expect(usedBy()).toEqual(['web', '', '1 container']))
  })

  it('names what a deletion does before it deletes', async () => {
    renderWithProviders(<ImagesPage />)
    await screen.findByText('web')
    await click('Delete image docker.io/library/nginx:1.25')
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Delete image docker.io/library/nginx:1.25?')
    expect(dialog).toHaveTextContent("It belongs to web. Without it, this container can't start again.")
    expect(deleted).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('docker.io/library/nginx:1.25')).not.toBeInTheDocument())
    expect(deleted).toHaveBeenCalledExactlyOnceWith(NGINX.id)
  })

  it('shows why an image was not deleted', async () => {
    server.use(http.delete('/api/container/images', () => HttpResponse.json({ error: 'in use' }, { status: 422 })))
    renderWithProviders(<ImagesPage />)
    await screen.findByText('web')
    await click('Delete image quay.io/other/app:1')
    await click('Delete')
    expect(await screen.findByText('in use')).toBeInTheDocument()
  })

  it('cleans up exactly the images it lists', async () => {
    renderWithProviders(<ImagesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete unused images' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'docker.io/library/redis:7 (4.00 MB)',
    ])
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('docker.io/library/redis:7')).not.toBeInTheDocument())
    expect(deleted.mock.calls).toEqual([[REDIS.id]])
  })

  it('says which images it could not clean up', async () => {
    server.use(http.delete('/api/container/images', () => HttpResponse.json({ error: 'in use' }, { status: 422 })))
    renderWithProviders(<ImagesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete unused images' }))
    await click('Delete')
    expect(await screen.findByText('Not deleted: docker.io/library/redis:7: in use')).toBeInTheDocument()
  })

  it('pulls an image', async () => {
    server.use(
      http.post('/api/container/images', async ({ request }) => {
        const { name } = (await request.json()) as { name: string }
        if (name === 'nope') return HttpResponse.json({ error: 'Error: not found' }, { status: 422 })
        images = [...images, image('d', name)]
        return HttpResponse.json({ message: '' })
      }),
    )
    renderWithProviders(<ImagesPage />)
    await screen.findByText('web')
    await click('Pull image')
    expect(screen.getByRole('button', { name: 'Pull' })).toBeDisabled()
    await fill(screen.getByRole('textbox', { name: 'Image' }), 'nope')
    await click('Pull')
    expect(await screen.findByText('Error: not found')).toBeInTheDocument()
    await fill(screen.getByRole('textbox', { name: 'Image' }), 'docker.io/library/busybox:1')
    await click('Pull')
    expect(await screen.findByText('Pulled docker.io/library/busybox:1.')).toBeInTheDocument()
    expect(screen.getByText('docker.io/library/busybox:1')).toBeInTheDocument()
  })
})
