import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import FilesLayout from './FilesLayout'
import FilesPage from './FilesPage'

function Address() {
  return <p data-testid="address">{useLocation().pathname}</p>
}

const renderFiles = (route = '/files') =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/files" element={<FilesLayout />}>
          <Route index element={<FilesPage />} />
          <Route path=":top/*" element={<FilesPage />} />
        </Route>
      </Routes>
      <Address />
    </>,
    { route },
  )

const address = () => screen.getByTestId('address').textContent

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:mock-url') as unknown as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()

  server.use(http.get('/api/files/roots', () => HttpResponse.json({ enabled: true, roots: ['/config', '/var/log'] })))
})

describe('FilesPage', () => {
  it('shows an error when the roots list fails to load', async () => {
    server.use(http.get('/api/files/roots', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderFiles()
    expect(await screen.findByText(/failed to load the list of browsable directories/i)).toBeInTheDocument()
  })

  it('does not exist if the file browser is off', async () => {
    server.use(http.get('/api/files/roots', () => HttpResponse.json({ enabled: false, roots: [] })))
    renderFiles()
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Files' })).not.toBeInTheDocument()
  })

  it('lists the first root directory by default', async () => {
    server.use(
      http.get('/api/files', ({ request }) => {
        expect(new URL(request.url).searchParams.get('path')).toBe('/config')
        return HttpResponse.json({
          path: '/config',
          isDirectory: true,
          entries: [
            { name: 'scripts', isDir: true, permissions: 'drwxr-xr-x', size: '4.0K', modified: 'Jan  1 00:00' },
            { name: 'config.boot', isDir: false, permissions: 'rw-r--r--', size: '123', modified: 'Jan  1 00:00' },
          ],
        })
      }),
    )
    renderFiles()
    expect(await screen.findByText('config.boot')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'scripts/' })).toBeInTheDocument()
  })

  it('shows where a link points, after a space', async () => {
    server.use(
      http.get('/api/files', () =>
        HttpResponse.json({
          path: '/config',
          isDirectory: true,
          entries: [
            {
              name: 'latest',
              isDir: false,
              linkTarget: '/config/v2',
              permissions: 'lrwxrwxrwx',
              size: '9',
              modified: 'Jan  1 00:00',
            },
          ],
        }),
      ),
    )
    renderFiles()
    expect((await screen.findByRole('link', { name: 'latest' })).closest('td')).toHaveTextContent('latest → /config/v2')
  })

  it('shows a placeholder for an empty directory', async () => {
    server.use(
      http.get('/api/files', () => HttpResponse.json({ path: '/config', isDirectory: true, entries: [] })),
    )
    renderFiles()
    expect(await screen.findByText('This directory is empty.')).toBeInTheDocument()
  })

  it('navigates into a subdirectory when a directory row is clicked', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/files', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        if (path === '/config/scripts') {
          return HttpResponse.json({
            path: '/config/scripts',
            isDirectory: true,
            entries: [{ name: 'backup.sh', isDir: false, permissions: 'rwxr-xr-x', size: '456', modified: 'Jan 2' }],
          })
        }
        return HttpResponse.json({
          path: '/config',
          isDirectory: true,
          entries: [{ name: 'scripts', isDir: true, permissions: 'drwxr-xr-x', size: '4.0K', modified: 'Jan  1' }],
        })
      }),
    )
    renderFiles()
    await user.click(await screen.findByText('scripts/'))
    expect(await screen.findByText('backup.sh')).toBeInTheDocument()
  })

  it('shows file content, metadata, and lets the breadcrumb navigate back up', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/files', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        if (path === '/config/config.boot') {
          return HttpResponse.json({
            path: '/config/config.boot',
            isDirectory: false,
            type: 'ASCII text',
            owner: 'root:vyattacfg',
            permissions: 'rw-r--r--',
            modified: '2024-01-01 12:00:00',
            isBinary: false,
            content: "set system host-name 'vyos'\n",
          })
        }
        return HttpResponse.json({
          path: '/config',
          isDirectory: true,
          entries: [
            { name: 'config.boot', isDir: false, permissions: 'rw-r--r--', size: '123', modified: 'Jan  1' },
          ],
        })
      }),
    )
    renderFiles()
    await user.click(await screen.findByText('config.boot'))

    expect(await screen.findByText(/ASCII text/)).toBeInTheDocument()
    expect(screen.getByText(/set system host-name/)).toBeInTheDocument()

    expect(address()).toBe('/files/config/config.boot')
    await user.click(within(screen.getByRole('navigation', { name: 'Path' })).getByRole('link', { name: '/config' }))
    expect(await screen.findByRole('link', { name: 'config.boot' })).toBeInTheDocument()
    expect(address()).toBe('/files/config')
  })

  it('shows a binary-file note and a hex dump instead of raw content', async () => {
    server.use(
      http.get('/api/files', () =>
        HttpResponse.json({
          path: '/config/some.bin',
          isDirectory: false,
          type: 'data',
          isBinary: true,
          content: '00000000  23 21 2f 62 69 6e 2f 62  61 73 68 0a  |#!/bin/bash.|',
        }),
      ),
    )
    renderFiles()
    expect(await screen.findByText(/binary file/i)).toBeInTheDocument()
    expect(screen.getByText(/23 21 2f 62/)).toBeInTheDocument()
  })

  it('says why the content of a file is not shown', async () => {
    server.use(
      http.get('/api/files', () =>
        HttpResponse.json({
          path: '/var/log/app.log',
          isDirectory: false,
          type: 'data',
          isBinary: true,
          hidden: 'Binary log, not shown.',
        }),
      ),
    )
    renderFiles()
    expect(await screen.findByText('Binary log, not shown.')).toBeInTheDocument()
    expect(screen.queryByText(/hex dump/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Download/ })).not.toBeInTheDocument()
  })

  it('shows a truncation note when the content was cut short', async () => {
    server.use(
      http.get('/api/files', () =>
        HttpResponse.json({
          path: '/config/huge.txt',
          isDirectory: false,
          type: 'ASCII text',
          content: 'x'.repeat(100),
          truncated: true,
        }),
      ),
    )
    renderFiles()
    expect(await screen.findByText(/cut off here/i)).toBeInTheDocument()
  })

  it('downloads the current file content when Download is clicked', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/files', () =>
        HttpResponse.json({
          path: '/config/config.boot',
          isDirectory: false,
          type: 'ASCII text',
          content: "set system host-name 'vyos'\n",
        }),
      ),
    )
    renderFiles()
    await user.click(await screen.findByRole('button', { name: 'Download' }))
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)
  })

  it('switches to the /var/log root when its tab is clicked', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/files', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        return HttpResponse.json({
          path,
          isDirectory: true,
          entries: path === '/var/log' ? [{ name: 'messages', isDir: false, permissions: 'rw-r--r--', size: '1K', modified: 'Jan 1' }] : [],
        })
      }),
    )
    renderFiles()
    await screen.findByText('This directory is empty.')

    await user.click(screen.getByRole('link', { name: '/var/log' }))
    expect(await screen.findByText('messages')).toBeInTheDocument()
  })

  it('shows an error message when a directory/file fetch fails', async () => {
    server.use(http.get('/api/files', () => HttpResponse.json({ error: 'not found' }, { status: 502 })))
    renderFiles()
    expect(await screen.findByText(/failed to load \/config/i)).toBeInTheDocument()
  })

  it('opens the path in the address, and starts the breadcrumbs at the browsable directory', async () => {
    let requested: string | null = null
    server.use(
      http.get('/api/files', ({ request }) => {
        requested = new URL(request.url).searchParams.get('path')
        return HttpResponse.json({ path: requested, isDirectory: true, entries: [] })
      }),
    )
    renderFiles('/files/var/log/nginx')
    expect(await screen.findByText('This directory is empty.')).toBeInTheDocument()
    expect(requested).toBe('/var/log/nginx')
    expect(screen.getByRole('link', { name: '/var/log', current: 'page' })).toBeInTheDocument()
    const path = within(screen.getByRole('navigation', { name: 'Path' }))
    expect(path.getAllByRole('link').map((link) => link.textContent)).toEqual(['/var/log'])
  })

  it('does not link to files that can not be opened', async () => {
    const file = { isDir: false, permissions: '-rw-r--r--', size: '14K', modified: 'Jan 1' }
    server.use(
      http.get('/api/files', () =>
        HttpResponse.json({
          path: '/config',
          isDirectory: true,
          entries: [
            { ...file, name: 'config.boot', blocked: true },
            { ...file, name: 'notes.txt' },
          ],
        }),
      ),
    )
    renderFiles()
    expect(await screen.findByRole('link', { name: 'notes.txt' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /config\.boot.*Not shown/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'config.boot' })).not.toBeInTheDocument()
  })

  it.each([
    'config.boot',
    'config.boot.20261229-101500.pre-migration',
    '.config.boot.k3j2h1ab',
    'tmpk3_2h1ab',
    'test.boot',
    'test.boot.20261229-101500.pre-migration',
  ])('points to the masked configuration instead of %s', async (name) => {
    server.use(http.get('/api/files', () => HttpResponse.json({ error: 'refused' }, { status: 400 })))
    renderFiles(`/files/config/${name}`)
    expect(await screen.findByRole('alert')).toHaveTextContent('contains passwords and keys in plain text')
    expect(screen.getByRole('link', { name: 'Set Commands' })).toHaveAttribute('href', '/config-tree/set-commands')
  })

  it('explains why a path is refused', async () => {
    server.use(http.get('/api/files', () => HttpResponse.json({ error: 'refused' }, { status: 400 })))
    renderFiles('/files/etc/shadow')
    const refused = await screen.findByRole('alert')
    expect(refused).toHaveTextContent("This app doesn't show /etc/shadow.")
    expect(refused).toHaveTextContent(/and have no spaces or special characters in the name/)
  })
})
