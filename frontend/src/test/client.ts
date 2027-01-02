import { http, HttpResponse } from 'msw'
import { server } from './mocks/server'

/** Lets the router say that the user's own device has this address. */
export const loadClient = (client: string, answer: { proxied?: boolean; clientRoute?: string; clientInterface?: string } = {}) =>
  server.use(
    http.get('/api/access-addresses', () =>
      HttpResponse.json({ client, clientRoute: '', clientGateways: [], gateways: [], incomplete: false, apiReach: 'local', apiPort: 443, ...answer }),
    ),
  )
