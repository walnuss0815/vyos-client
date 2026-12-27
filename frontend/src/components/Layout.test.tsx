import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lazyPage } from '../lib/lazyPage'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import { useSessionStore } from '../store/session'
import { DEFAULT_DOCUMENT_TITLE } from '../lib/constants'
import Layout from './Layout'

beforeEach(() => {
  useSessionStore.setState({ user: 'admin', status: 'authenticated' })
})

afterEach(() => {
  document.title = ''
})

describe('Layout', () => {
  it('shows the default name in the tab title while the hostname is loading', () => {
    server.use(http.get('/api/system/info', () => new Promise(() => {})))
    renderWithProviders(<Layout />)
    expect(document.title).toBe(`Dashboard · ${DEFAULT_DOCUMENT_TITLE}`)
  })

  it.each([
    ['/', 'Dashboard'],
    ['/nat/source', 'NAT'],
    ['/config-tree', 'Config Tree'],
    ['/nowhere', 'Page not found'],
  ])('names page and router in the tab title of %s', async (route, page) => {
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'my-router', version: '1.5' })),
    )
    renderWithProviders(<Layout />, { route })
    await waitFor(() => expect(document.title).toBe(`${page} · my-router`))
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
    expect(document.title).toBe(`Dashboard · ${DEFAULT_DOCUMENT_TITLE}`)
  })

  it.each([
    ['/nat/source', 1],
    ['/', 0],
  ])('shows the configuration warnings on %s %i times', async (route, times) => {
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'my-router', version: '1.5', configWarningsEnabled: true }),
      ),
      http.get('/api/config/tree', () => HttpResponse.json({ data: { login: { user: { alice: {} } } } })),
    )
    const { queryClient } = renderWithProviders(<Layout />, { route })
    await waitFor(() => expect(document.title).toContain('my-router'))
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.queryAllByText('1 configuration warning')).toHaveLength(times)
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

  it('groups the menu entries in labelled lists', () => {
    renderWithProviders(<Layout />)
    const menu = within(screen.getByRole('navigation', { name: 'Main menu' }))
    const labels = (group: string) =>
      within(menu.getByRole('list', { name: group }))
        .getAllByRole('link')
        .map((link) => link.textContent)

    expect(labels('Network')).toEqual(['Interfaces', 'Protocols', 'Load Balancing', 'QoS', 'High Availability'])
    expect(labels('Security')).toEqual(['Firewall', 'NAT', 'VPN', 'Policy', 'PKI'])
    expect(labels('Services')).toEqual(['Service', 'Container'])
    expect(labels('System')).toEqual(['System', 'Logs', 'Files', 'Config Tree'])
    expect(menu.getAllByRole('link')).toHaveLength(17)
    expect(menu.getByRole('link', { name: 'Protocols' })).toHaveAttribute('href', '/protocols')
  })

  it('marks the open area for screen readers', () => {
    renderWithProviders(<Layout />, { route: '/nat/source' })
    const menu = within(screen.getByRole('navigation', { name: 'Main menu' }))
    expect(menu.getByRole('link', { current: 'page' })).toHaveTextContent('NAT')
  })

  it('has a link that skips the menu', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Layout />)
    await user.tab()
    const link = screen.getByRole('link', { name: 'Skip to content' })
    expect(link).toHaveFocus()
    expect(link).toHaveAttribute('href', `#${screen.getByRole('main').id}`)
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
    // Also in the phone's top bar, which only CSS hides.
    expect(await screen.findAllByText('my-router')).toHaveLength(2)
  })

  it('shows the app name next to the hostname', async () => {
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'my-router', version: '1.5' })),
    )
    renderWithProviders(<Layout />)
    await screen.findAllByText('my-router')
    expect(screen.getByText('VyOS Client')).toBeInTheDocument()
  })

  it('shows the default name in the menu while the hostname is loading', () => {
    server.use(http.get('/api/system/info', () => new Promise(() => {})))
    renderWithProviders(<Layout />)
    // In the menu above the app name, and in the phone's top bar.
    expect(screen.getAllByText(DEFAULT_DOCUMENT_TITLE)).toHaveLength(3)
  })

  it('shows the theme toggle in the sidebar', () => {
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

  describe('phone menu', () => {
    async function openMenu(route = '/') {
      const user = userEvent.setup()
      renderWithProviders(<Layout />, { route })
      const button = screen.getByRole('button', { name: 'Open menu' })
      await user.click(button)
      return { user, button, menu: within(screen.getByRole('dialog', { name: /^Menu/ })) }
    }

    it('is not in the page until it is opened', () => {
      renderWithProviders(<Layout />)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getAllByRole('link', { name: 'Firewall' })).toHaveLength(1)
    })

    it('takes the focus and gives it back on Escape', async () => {
      const { user, button } = await openMenu()
      await waitFor(() => expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement))

      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() => expect(button).toHaveFocus())
    })

    it('closes with its close button', async () => {
      const { user, menu } = await openMenu()
      await user.click(menu.getByRole('button', { name: 'Close' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it.each(['Firewall', 'Dashboard'])('closes after choosing %s on the dashboard', async (name) => {
      const { user, menu } = await openMenu()
      await user.click(menu.getByRole('link', { name }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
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
