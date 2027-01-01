import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SystemImage } from '../../lib/vyosApi'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ImagesPage from './ImagesPage'

const URL_FIELD = 'Address of the ISO file'
const ISO = 'https://example.com/vyos.iso'
let images: SystemImage[]

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const confirm = async (name: string) =>
  userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  images = [
    { name: '1.5', isDefaultBoot: true, isRunning: true },
    { name: '1.4', isDefaultBoot: false, isRunning: false },
  ]
  server.use(http.get('/api/system/images', () => HttpResponse.json({ images })))
})

describe('ImagesPage (System)', () => {
  it('lists the images', async () => {
    renderWithProviders(<ImagesPage />)
    expect(await screen.findByRole('row', { name: /^1\.5\s*Running\s*Default boot/ })).toBeInTheDocument()
    expect(screen.queryByText(/still runs/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /image 1\.5$/ })).not.toBeInTheDocument()
  })

  it('shows an empty list and a failed load', async () => {
    images = []
    renderWithProviders(<ImagesPage />)
    expect(await screen.findByText('No system images found.')).toBeInTheDocument()
    server.use(http.get('/api/system/images', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<ImagesPage />)
    expect(await screen.findByText('Failed to load system images.')).toBeInTheDocument()
  })

  // It used to queue `set system image default-boot`, which is no
  // configuration path: VyOS rejected the whole commit.
  it('sets the default boot image at once, and then asks for a reboot', async () => {
    let requested: unknown
    server.use(
      http.put('/api/system/images/default', async ({ request }) => {
        requested = await request.json()
        images = images.map((image) => ({ ...image, isDefaultBoot: image.name === '1.4' }))
        return HttpResponse.json({ message: 'ok' })
      }),
    )
    renderWithProviders(<ImagesPage />)
    await screen.findByText('1.4')
    await click('Set as default boot image 1.4')
    expect(await screen.findByRole('dialog')).toHaveTextContent(/its own saved configuration/)
    expect(requested).toBeUndefined()
    await confirm('Set as default boot')

    expect(await screen.findByText(/still runs 1\.5\. It starts 1\.4 with the next reboot/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Power' })).toHaveAttribute('href', '/system/power')
    expect(requested).toEqual({ name: '1.4' })
    expect(usePendingChangesStore.getState().changes).toEqual([])
    // Neither the default nor the running image can be deleted.
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
  })

  it('shows why the default boot image could not be set', async () => {
    server.use(
      http.put('/api/system/images/default', () => HttpResponse.json({ error: 'cannot be found' }, { status: 422 })),
    )
    renderWithProviders(<ImagesPage />)
    await screen.findByText('1.4')
    await click('Set as default boot image 1.4')
    await confirm('Set as default boot')
    expect(await screen.findByText('cannot be found')).toBeInTheDocument()
  })

  it('deletes an image after a confirmation', async () => {
    let deleted: string | null = null
    server.use(
      http.delete('/api/system/images', ({ request }) => {
        deleted = new URL(request.url).searchParams.get('name')
        images = images.slice(0, 1)
        return HttpResponse.json({ message: '' })
      }),
    )
    renderWithProviders(<ImagesPage />)
    await screen.findByText('1.4')
    await click('Delete image 1.4')
    expect(deleted).toBeNull()
    await confirm('Delete')
    await waitFor(() => expect(screen.queryByText('1.4')).not.toBeInTheDocument())
    expect(deleted).toBe('1.4')
  })

  it('installs an image once the risk is acknowledged', async () => {
    let requested: unknown
    server.use(
      http.post('/api/system/images', async ({ request }) => {
        requested = await request.json()
        images = [...images, { name: '1.6', isDefaultBoot: false, isRunning: false }]
        return HttpResponse.json({ message: 'installed successfully' })
      }),
    )
    renderWithProviders(<ImagesPage />)
    await screen.findByText('1.4')
    await click('Install image')
    await fill(await screen.findByRole('textbox', { name: URL_FIELD }), ISO)
    expect(screen.getByRole('button', { name: 'Install' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: /console/ }))
    await confirm('Install')

    expect(await screen.findByText('installed successfully')).toBeInTheDocument()
    expect(await screen.findByText('1.6')).toBeInTheDocument()
    expect(requested).toEqual({ url: ISO })
  })

  it('warns in the dialog that the next reboot starts the new version', async () => {
    renderWithProviders(<ImagesPage />)
    await click('Install image')
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/starts the new version at its next reboot/)
    expect(dialog).toHaveTextContent(/unplanned one/)
    expect(dialog).toHaveTextContent(/Safe apply expires/)
    expect(dialog).toHaveTextContent(/Changes you save after the install are missing in the new version/)
  })

  it('keeps the input when installing fails', async () => {
    server.use(
      http.post('/api/system/images', () => HttpResponse.json({ error: 'not enough disk space' }, { status: 502 })),
    )
    renderWithProviders(<ImagesPage />)
    await click('Install image')
    await fill(await screen.findByRole('textbox', { name: URL_FIELD }), ISO)
    await userEvent.click(screen.getByRole('checkbox', { name: /console/ }))
    await confirm('Install')
    expect(await screen.findByText('not enough disk space')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: URL_FIELD })).toHaveValue(ISO)
  })
})
