import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import App from './App'
import { useSessionStore } from './store/session'
import { server } from './test/mocks/server'
import { renderWithProviders } from './test/testUtils'

beforeEach(() => {
  useSessionStore.setState({ user: 'admin', status: 'authenticated' })
})

it("opens an area's first tab from its bare URL", async () => {
  server.use(http.get('/api/*', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<App />, { route: '/nat' })

  expect(await screen.findByRole('link', { name: 'Source', current: 'page' })).toBeVisible()
})
