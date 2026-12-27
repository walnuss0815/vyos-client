import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lazyPage } from '../lib/lazyPage'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import { useSessionStore } from '../store/session'
import Layout, { DEFAULT_DOCUMENT_TITLE } from './Layout'

beforeEach(() => {
  useSessionStore.setState({ user: 'admin', status: 'authenticated' })
})

afterEach(() => {
  document.title = ''
})

describe('Layout', () => {
  it('sets the document title to the default while the hostname is loading', () => {
    server.use(http.get('/api/system/info', () => new Promise(() => {})))
    renderWithProviders(<Layout />)
    expect(document.title).toBe(DEFAULT_DOCUMENT_TITLE)
  })

  it("sets the document title to the router's hostname once it loads", async () => {
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'my-router', version: '1.5' })),
    )
    renderWithProviders(<Layout />)
    await waitFor(() => {
      expect(document.title).toBe('my-router')
    })
  })

  it('falls back to the default title if the hostname query fails', async () => {
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })),
    )
    renderWithProviders(<Layout />)
    // Give the (failed) query a tick to settle, then confirm we never
    // ended up with something like "[object Object]" or "undefined".
    await waitFor(() => {
      expect(screen.getByText('admin')).toBeInTheDocument()
    })
    expect(document.title).toBe(DEFAULT_DOCUMENT_TITLE)
  })

  it('clears the query cache once logout completes', async () => {
    const queryClient = createTestQueryClient()
    const clearSpy = vi.spyOn(queryClient, 'clear')
    const user = userEvent.setup()
    renderWithProviders(<Layout />, { queryClient })

    await user.click(screen.getByRole('button', { name: /sign out/i }))

    await waitFor(() => expect(clearSpy).toHaveBeenCalled())
    expect(useSessionStore.getState().status).toBe('anonymous')
  })

  it('labels the routing nav item "Routing", not "Routes"', () => {
    renderWithProviders(<Layout />)
    expect(screen.getByRole('link', { name: 'Routing' })).toHaveAttribute('href', '/routes')
    expect(screen.queryByRole('link', { name: 'Routes' })).not.toBeInTheDocument()
  })

  it('hints the Files nav item is off when the file browser is disabled', async () => {
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'test-router', version: '1.5', fileBrowserEnabled: false }),
      ),
    )
    renderWithProviders(<Layout />)
    await screen.findAllByText('test-router')
    expect(screen.getByRole('link', { name: /files/i })).toHaveTextContent('(off)')
  })

  it('does not hint the Files nav item is off when the file browser is enabled', async () => {
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'test-router', version: '1.5', fileBrowserEnabled: true }),
      ),
    )
    renderWithProviders(<Layout />)
    await screen.findAllByText('test-router')
    expect(screen.getByRole('link', { name: /files/i })).not.toHaveTextContent('(off)')
  })

  it("shows the router's hostname in the sidebar header once loaded", async () => {
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'my-router', version: '1.5' })),
    )
    renderWithProviders(<Layout />)
    // Appears twice: once in the always-present sidebar header, once
    // in the mobile-only top bar (hidden via CSS at lg: and up, but
    // still present in the DOM in jsdom, which doesn't evaluate media
    // queries) - see Layout.tsx's off-canvas sidebar.
    expect(await screen.findAllByText('my-router')).toHaveLength(2)
    // No leftover lowercase static label from before the hostname was
    // shown here - distinct from the deliberate "VyOS Client" brand
    // eyebrow asserted below, which is a small permanent label above
    // the hostname, not a hostname replacement.
    expect(screen.queryByText('vyos-client')).not.toBeInTheDocument()
  })

  it('shows a permanent "VyOS Client" brand label in the sidebar header, regardless of hostname load state', async () => {
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'my-router', version: '1.5' })),
    )
    renderWithProviders(<Layout />)
    await screen.findAllByText('my-router')
    expect(screen.getByText('VyOS Client')).toBeInTheDocument()
  })

  it('shows the default title in the sidebar header while loading', () => {
    server.use(http.get('/api/system/info', () => new Promise(() => {})))
    renderWithProviders(<Layout />)
    // The mobile top bar's hostname-or-fallback span, plus the
    // sidebar's own hostname-or-fallback span, plus the sidebar's
    // permanent "VyOS Client" brand eyebrow (always literally
    // DEFAULT_DOCUMENT_TITLE's own text) - three, not two.
    expect(screen.getAllByText(DEFAULT_DOCUMENT_TITLE)).toHaveLength(3)
  })

  it('shows the theme toggle in the sidebar header', () => {
    renderWithProviders(<Layout />)
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument()
  })

  it('links to the GitHub repo in the sidebar footer', () => {
    renderWithProviders(<Layout />)
    const link = screen.getByRole('link', { name: /view source on github/i })
    expect(link).toHaveAttribute('href', 'https://github.com/walnuss0815/vyos-client')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  })

  describe('off-canvas sidebar (below the lg: breakpoint)', () => {
    it('has no backdrop until the hamburger button is clicked', () => {
      renderWithProviders(<Layout />)
      expect(document.querySelector('[aria-hidden="true"].bg-black\\/60')).not.toBeInTheDocument()
    })

    it('shows a backdrop after opening the drawer', async () => {
      const user = userEvent.setup()
      renderWithProviders(<Layout />)

      await user.click(screen.getByRole('button', { name: 'Open menu' }))

      expect(document.querySelector('[aria-hidden="true"].bg-black\\/60')).toBeInTheDocument()
    })

    it('closes the drawer when the backdrop is clicked', async () => {
      const user = userEvent.setup()
      renderWithProviders(<Layout />)

      await user.click(screen.getByRole('button', { name: 'Open menu' }))
      const backdrop = document.querySelector('[aria-hidden="true"].bg-black\\/60')
      if (!backdrop) throw new Error('backdrop not found')
      await user.click(backdrop)

      expect(document.querySelector('[aria-hidden="true"].bg-black\\/60')).not.toBeInTheDocument()
    })

    it('closes the drawer after navigating to a different page', async () => {
      const user = userEvent.setup()
      renderWithProviders(<Layout />)

      await user.click(screen.getByRole('button', { name: 'Open menu' }))
      expect(document.querySelector('[aria-hidden="true"].bg-black\\/60')).toBeInTheDocument()

      await user.click(screen.getByRole('link', { name: 'Firewall' }))

      expect(document.querySelector('[aria-hidden="true"].bg-black\\/60')).not.toBeInTheDocument()
    })
  })
})

describe('Layout with pages that are downloaded when opened', () => {
  function renderWithLogsPage(load: Parameters<typeof lazyPage>[0]) {
    const LogsPage = lazyPage(load)
    renderWithProviders(
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<p>Dashboard content</p>} />
          <Route path="/logs" element={<LogsPage />} />
          <Route path="/files" element={<p>Files content</p>} />
        </Route>
      </Routes>,
    )
  }

  it('keeps the previous page visible until the next one is loaded', async () => {
    const user = userEvent.setup()
    let finish = (_page: { default: () => React.JSX.Element }) => {}
    renderWithLogsPage(() => new Promise((resolve) => (finish = resolve)))

    await user.click(screen.getByRole('link', { name: 'Logs' }))
    expect(screen.getByText('Dashboard content')).toBeVisible()

    finish({ default: () => <p>Logs content</p> })
    expect(await screen.findByText('Logs content')).toBeVisible()
    expect(screen.queryByText('Dashboard content')).not.toBeInTheDocument()
  })

  it('offers a reload when a page fails to load, and still opens other pages', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    renderWithLogsPage(() => Promise.reject(new TypeError('Failed to fetch')))

    await user.click(screen.getByRole('link', { name: 'Logs' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("This page couldn't be loaded")
    expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible()

    await user.click(screen.getByRole('link', { name: /^Files/ }))
    expect(await screen.findByText('Files content')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    consoleError.mockRestore()
  })
})
