import { http, HttpResponse } from 'msw'
import { server } from './mocks/server'

/** Lets the router say that the user's own device has this address. */
export const loadClient = (client: string, answer: { proxied?: boolean; clientRoute?: string } = {}) =>
  server.use(
    http.get('/api/access-addresses', () =>
      HttpResponse.json({ client, clientRoute: '', clientGateways: [], gateways: [], incomplete: false, ...answer }),
    ),
  )
