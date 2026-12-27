import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { commit } from './vyosApi'

it('does not send the additive mark, which the backend would reject', async () => {
  let body: unknown
  server.use(
    http.post('/api/config/commit', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ pendingConfirm: false })
    }),
  )
  await commit([{ op: 'set', path: ['system', 'name-server'], value: '192.0.2.1', additive: true }])
  expect(body).toEqual({ ops: [{ op: 'set', path: ['system', 'name-server'], value: '192.0.2.1' }] })
})
