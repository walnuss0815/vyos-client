import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ImageInstall, SystemImage, SystemImageChanges } from '../../lib/vyosApi'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import ImagesPage from './ImagesPage'

let images: SystemImage[]
let install: ImageInstall | null
let changes: SystemImageChanges

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const trust = async () => userEvent.click(await screen.findByRole('checkbox', { name: /trust/ }))
const confirm = async (name: string) =>
  userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  images = [
    { name: '1.5', isDefaultBoot: true, isRunning: true },
    { name: '1.4', isDefaultBoot: false, isRunning: false },
  ]
  install = null
  changes = { lines: [], unsavedChanges: false, otherVersion: false }
  server.use(
    http.get('/api/system/images', () => HttpResponse.json({ images, install })),
    http.get('/api/system/images/changes', () => HttpResponse.json(changes)),
  )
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

  it('says on a live system at once that it cannot be updated', async () => {
    images = []
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: { 'update-check': { url: 'https://example.com/v.json' } } })),
      http.post('/api/system/images/check-update', () =>
        HttpResponse.json({ installed: '1.5', offered: '1.6', url: 'https://example.com/1.6.iso' }),
      ),
    )
    renderWithProviders(<ImagesPage />)
    expect(await screen.findByText(/A live system can't be updated/)).toBeInTheDocument()
    expect(screen.queryByText(/Step \d of 5/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install image' })).not.toBeInTheDocument()

    // What VyOS offers is still good to know.
    await userEvent.click(await screen.findByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText('VyOS offers version 1.6')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install this version' })).not.toBeInTheDocument()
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
    await trust()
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
    await trust()
    await confirm('Set as default boot')
    expect(await screen.findByText('cannot be found')).toBeInTheDocument()
  })

  describe('before another image becomes the default', () => {
    let requested: string[]
    const button = () => screen.getByRole('button', { name: 'Set as default boot' })
    beforeEach(() => {
      requested = []
      server.use(
        http.put('/api/system/images/default', async ({ request }) => {
          requested.push(((await request.json()) as { name: string }).name)
          return HttpResponse.json({ message: '' })
        }),
      )
    })
    const open = async (name = '1.4') => {
      renderWithProviders(<ImagesPage />)
      await screen.findByText(name)
      await click(`Set as default boot image ${name}`)
    }

    it('shows what gets lost, and asks for trust without a known signature', async () => {
      changes = { lines: [{ added: true, words: ['system', 'domain-name', 'new.example'] }], unsavedChanges: true, otherVersion: false }
      await open()
      expect(await screen.findByText(/system domain-name new\.example/)).toBeInTheDocument()
      expect(screen.getByText(/These changes are missing in 1\.4/)).toBeInTheDocument()
      expect(screen.getByText(/changes that aren't saved/)).toBeInTheDocument()
      expect(button()).toBeDisabled()
      await trust()
      await confirm('Set as default boot')
      await waitFor(() => expect(requested).toEqual(['1.4']))
    })

    it('says if the differences can come from a conversion', async () => {
      changes = { lines: [{ added: false, words: ['system', 'name', 'r1'] }], unsavedChanges: false, otherVersion: true }
      await open()
      expect(await screen.findByText(/in 1\.4 was written by another version of VyOS/)).toBeInTheDocument()
      expect(screen.getByText(/system name r1/)).toBeInTheDocument()
      expect(screen.queryByText(/are missing|Installing again/)).not.toBeInTheDocument()
    })

    it('asks for no trust if the signature is valid', async () => {
      install = {
        since: '2027-01-02T10:00:00Z',
        running: false,
        result: { name: '1.4', message: '', signatureValid: true, isDefaultBoot: false },
      }
      await open()
      expect(await within(screen.getByRole('dialog')).findByText(/has all saved changes/)).toBeInTheDocument()
      await waitFor(() => expect(button()).toBeEnabled())
      expect(screen.queryByRole('checkbox', { name: /trust/ })).not.toBeInTheDocument()
    })

    it('waits for the comparison', async () => {
      let compare = () => {}
      server.use(
        http.get('/api/system/images/changes', async () => {
          await new Promise<void>((resolve) => (compare = resolve))
          return HttpResponse.json(changes)
        }),
      )
      await open()
      await trust()
      expect(button()).toBeDisabled()
      compare()
      await waitFor(() => expect(button()).toBeEnabled())
    })

    it('warns if nothing can be compared, but allows it', async () => {
      server.use(
        http.get('/api/system/images/changes', () => HttpResponse.json({ error: 'It may be encrypted.' }, { status: 404 })),
      )
      await open()
      expect(await screen.findByText(/Can't compare.*It may be encrypted/)).toBeInTheDocument()
      await trust()
      await confirm('Set as default boot')
      await waitFor(() => expect(requested).toEqual(['1.4']))
    })

    it('stops if the configuration has changed since it was compared', async () => {
      await open()
      await screen.findByText(/has all saved changes/)
      await trust()
      changes = { lines: [{ added: true, words: ['system', 'domain-name', 'new.example'] }], unsavedChanges: false, otherVersion: false }
      await confirm('Set as default boot')
      expect(await screen.findByText(/changed in the meantime/)).toBeInTheDocument()
      expect(requested).toEqual([])
    })

    it('asks nothing more for the running image', async () => {
      images = images.map((image) => ({ ...image, isDefaultBoot: !image.isDefaultBoot }))
      await open('1.5')
      expect(screen.queryByRole('checkbox', { name: /trust/ })).not.toBeInTheDocument()
      await confirm('Set as default boot')
      await waitFor(() => expect(requested).toEqual(['1.5']))
    })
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
})
