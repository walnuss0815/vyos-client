import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { theme } from '../../lib/mantineTheme'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import { routes } from '../../routes'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { useSessionStore } from '../../store/session'
import { useUnqueuedInputStore } from '../../store/unqueuedInput'
import { server } from '../../test/mocks/server'
import { createTestQueryClient, fill } from '../../test/testUtils'

// The first test to open a page also loads its code.
configure({ asyncUtilTimeout: 5000 })

const CONFIG: Record<string, unknown> = {
  system: { 'host-name': 'r1', 'domain-name': 'example.com' },
  nat: {
    destination: {
      rule: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`${i + 1}0`, { description: `Forward ${i + 1}` }])),
    },
  },
  interfaces: { macsec: { macsec0: { description: 'Road warriors', security: { mka: { cak: MASK_PLACEHOLDER } } } } },
}

let requests: string[]

function renderApp(address = '/logs') {
  const router = createMemoryRouter(routes, { initialEntries: [address] })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MantineProvider theme={theme} env="test" withCssVariables={false} withGlobalClasses={false}>
        <RouterProvider router={router} />
      </MantineProvider>
    </QueryClientProvider>,
  )
  return { address: () => router.state.location.pathname + router.state.location.hash }
}

const dialog = () => screen.queryByRole('dialog', { name: 'Search' })
const field = () => screen.getByRole('combobox', { name: 'Search' })
const inDialog = () => within(dialog()!)
const options = () => inDialog().queryAllByRole('option').map((option) => option.textContent)
const selected = () => inDialog().getByRole('option', { selected: true })
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })

async function openSearch(query?: string) {
  await userEvent.keyboard('{Control>}k{/Control}')
  expect(dialog()).toBeVisible()
  await waitFor(() => expect(field()).toHaveFocus())
  if (query) await userEvent.type(field(), query)
}

beforeEach(() => {
  sessionStorage.clear()
  requests = []
  usePendingChangesStore.setState({ changes: [] })
  useUnqueuedInputStore.setState({ forms: [], asking: false })
  useSessionStore.setState({ user: 'admin', lastUser: 'admin', status: 'authenticated', signedOut: false })
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      requests.push(request.url)
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (CONFIG[path] ?? null) : CONFIG })
    }),
  )
})

describe('opening', () => {
  it('works with both buttons, and gives the focus back', async () => {
    renderApp()
    await heading('Logs')
    const buttons = screen.getAllByRole('button', { name: 'Search' })
    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      await userEvent.click(button)
      await waitFor(() => expect(field()).toHaveFocus())
      await userEvent.keyboard('{Escape}')
      expect(dialog()).not.toBeInTheDocument()
      expect(button).toHaveFocus()
    }
  })

  it('works from a text field and keeps its input', async () => {
    renderApp('/system/general')
    const domain = await screen.findByRole('textbox', { name: 'Domain name' })
    await fill(domain, 'example.net')
    await openSearch()
    await userEvent.keyboard('{Escape}')
    expect(domain).toHaveFocus()
    expect(domain).toHaveValue('example.net')
  })

  it('does not happen over a drawer, or twice', async () => {
    renderApp('/system/general')
    await userEvent.click(await screen.findByRole('button', { name: 'Add host name' }))
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(dialog()).not.toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await openSearch('nat')
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(field()).toHaveValue('nat')
  })

  it('needs a sign-in', async () => {
    useSessionStore.setState({ user: null, lastUser: null, status: 'anonymous' })
    renderApp()
    await screen.findByLabelText('Username')
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(dialog()).not.toBeInTheDocument()
  })
})

describe('results', () => {
  it('have pages first, and say how many are left out', async () => {
    renderApp()
    await openSearch('dest')
    await waitFor(() => expect(inDialog().getByRole('status')).toHaveTextContent('1 result'))
    expect(options()).toEqual(['NAT › Destination'])
    await fill(field(), 'forward')
    const group = await screen.findByRole('group', { name: /^NAT/ })
    expect(screen.getAllByRole('group', { name: /Pages|NAT/ })[0]).toHaveAccessibleName('Pages')
    expect(within(group).getAllByRole('option')).toHaveLength(5)
    expect(group).toHaveAccessibleName('NAT 2 more')
    expect(inDialog().getByRole('status')).toHaveTextContent(/results$/)
  })

  it('are chosen with the arrow keys and opened with Enter', async () => {
    const { address } = renderApp()
    await openSearch('nat')
    expect(options().slice(0, 3)).toEqual(['NAT › Source', 'NAT › Destination', 'NAT › Static'])
    expect(selected()).toHaveTextContent('NAT › Source')
    await userEvent.keyboard('{ArrowUp}')
    expect(selected()).toHaveTextContent(options().at(-1)!)
    await userEvent.keyboard('{ArrowDown}{ArrowDown}')
    expect(selected()).toHaveTextContent('NAT › Destination')
    expect(field()).toHaveAttribute('aria-activedescendant', selected().id)
    expect(field()).toHaveAttribute('aria-controls', inDialog().getByRole('listbox').id)
    await userEvent.keyboard('{Enter}')
    expect(dialog()).not.toBeInTheDocument()
    await waitFor(() => expect(address()).toBe('/nat/destination'))
  })

  it('open with a click, in the Config Tree without a page of their own', async () => {
    const { address } = renderApp()
    await openSearch('warriors')
    await userEvent.click(await screen.findByRole('option', { name: /macsec0/ }))
    await waitFor(() => expect(address()).toBe('/config-tree/tree#/interfaces/macsec/macsec0'))
    expect(await screen.findByRole('button', { name: 'macsec0', expanded: true })).toBeVisible()
    expect(screen.getByText('Road warriors')).toBeVisible()
  })

  it('leave a page with input only after the question', async () => {
    const { address } = renderApp('/system/general')
    const domain = await screen.findByRole('textbox', { name: 'Domain name' })
    await fill(domain, 'example.net')
    await openSearch('nat source{Enter}')
    expect(dialog()).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Discard your input?' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(address()).toBe('/system/general')
    expect(domain).toHaveValue('example.net')
    expect(domain).toHaveFocus()
    await openSearch('nat source{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(address()).toBe('/nat/source'))
  })

  it('never contain secrets, and the query is not sent', async () => {
    renderApp()
    await openSearch('macsec0')
    await screen.findByRole('option', { name: /macsec0/ })
    await fill(field(), MASK_PLACEHOLDER)
    expect(inDialog().getByRole('status')).toHaveTextContent(`Nothing found for "${MASK_PLACEHOLDER}".`)
    await fill(field(), 'private-key')
    expect(options()).toEqual([])
    expect(requests.join()).not.toMatch(/macsec0|cak/)
  })

  it('do not include queued changes, which is said', async () => {
    renderApp()
    await openSearch('forward 1')
    expect(dialog()).not.toHaveTextContent('Queued changes')
    act(() => queueChanges([{ op: 'set', path: ['vrf', 'name', 'red'] }], { kind: 'new', text: 'VRF red' }))
    expect(dialog()).toHaveTextContent('Queued changes are not included.')
  })
})

describe('without the configuration', () => {
  it('finds pages while it loads', async () => {
    let finish = () => {}
    server.use(
      http.get('/api/config/tree', async () => {
        await new Promise<void>((resolve) => (finish = resolve))
        return HttpResponse.json({ data: CONFIG })
      }),
    )
    renderApp()
    await openSearch('warriors')
    expect(inDialog().getByRole('status')).toHaveTextContent(/^Loading the configuration…$/)
    await fill(field(), 'reboot')
    expect(options()).toEqual(['System › Power'])
    await fill(field(), 'warriors')
    finish()
    expect(await screen.findByRole('option', { name: /macsec0/ })).toBeVisible()
  })

  it('finds pages if it fails, and tries again', async () => {
    renderApp()
    await heading('Logs')
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'x' }, { status: 502 }), { once: true }))
    await openSearch('warriors')
    expect(await screen.findByRole('alert')).toHaveTextContent('only pages can be found')
    expect(inDialog().getByRole('status')).toHaveTextContent('No page found for "warriors".')
    await fill(field(), 'reboot')
    expect(options()).toEqual(['System › Power'])
    await fill(field(), 'warriors')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('option', { name: /macsec0/ })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
