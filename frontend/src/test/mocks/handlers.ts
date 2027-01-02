import { http, HttpResponse } from 'msw'

/**
 * Default mock handlers for the backend-for-frontend API, used by
 * component tests. Individual tests can override these with
 * server.use(...) for specific scenarios (e.g. login failure).
 */
export const handlers = [
  http.post('/api/auth/login', async ({ request }) => {
    const body = (await request.json()) as { username: string; password: string }
    if (body.username === 'admin' && body.password === 'correct-password') {
      return HttpResponse.json(
        { user: 'admin' },
        {
          headers: {
            'Set-Cookie': 'vyos_client_csrf=test-csrf-token; Path=/',
          },
        },
      )
    }
    return HttpResponse.json({ error: 'invalid credentials' }, { status: 401 })
  }),

  http.get('/api/auth/session', () => {
    return HttpResponse.json({ user: 'admin' })
  }),

  http.post('/api/auth/logout', () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('/api/config/tree', () => {
    return HttpResponse.json({
      data: {
        system: {
          'host-name': 'test-router',
        },
      },
    })
  }),

  // So tests see all fields.
  http.get('/api/config/options', () => HttpResponse.json({ version: '1.5-rolling', options: null })),

  http.get('/api/config/set-commands', () => {
    return HttpResponse.json({ text: "set system host-name 'test-router'\n" })
  }),

  http.post('/api/config/commit', () => {
    return HttpResponse.json({ pendingConfirm: false })
  }),

  http.post('/api/config/commit/confirm', () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('/api/config/save', () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('/api/config/import', () => {
    return HttpResponse.json({ pendingConfirm: false })
  }),

  http.get('/api/system/info', () => {
    return HttpResponse.json({ hostname: 'test-router', version: '1.5-rolling', loginBanner: '' })
  }),

  http.get('/api/system/images', () => HttpResponse.json({ images: [], install: null })),

  http.get('/api/system/resources', () => {
    return HttpResponse.json({
      uptime: { uptime: '1d 2h 3m', load1: 5, load5: 3, load15: 1 },
      cpu: { cores: 4, model: 'Test CPU' },
      memory: { totalBytes: 4 * 1024 ** 3, freeBytes: 2 * 1024 ** 3, usedBytes: 2 * 1024 ** 3 },
      storage: {
        filesystem: '/dev/sda1',
        sizeBytes: 10 * 1024 ** 3,
        usedBytes: 5 * 1024 ** 3,
        availBytes: 5 * 1024 ** 3,
      },
      measuredAt: Date.now(),
    })
  }),

  http.get('/api/service/suricata/rules', () => HttpResponse.json({ present: true, modified: 'Dec 29 04:30' })),
  http.get('/api/service/webproxy/lists', () =>
    HttpResponse.json({ categories: ['adult', 'malware'], modified: 'Dec 27 04:30' }),
  ),
  http.get('/api/firewall/geoip-database', () => HttpResponse.json({ present: true, modified: 'Dec 24 00:15' })),

  http.get('/api/interfaces', () => {
    return HttpResponse.json({ interfaces: [], measuredAt: Date.now() })
  }),

  http.get('/api/interfaces/link', () => {
    return HttpResponse.json({ links: {} })
  }),

  http.get('/api/interfaces/:name/link-changes', () => {
    return HttpResponse.json({ ups: 1, downs: 0 })
  }),

  http.get('/api/interfaces/:name/card', () => {
    return HttpResponse.json({
      speedMbps: 1000, duplex: 'full', driver: 'igb', autoNegotiation: true,
      modes: ['100/half', '100/full', '1000/full'], ringRxMax: 4096, ringTxMax: 4096, offloads: ['gro', 'gso', 'tso', 'sg'],
    })
  }),

  http.get('/api/interfaces/wireguard', () => {
    return HttpResponse.json({ interfaces: [] })
  }),

  http.get('/api/interfaces/openvpn', () => {
    return HttpResponse.json({ servers: [] })
  }),

  http.get('/api/dhcp/client-leases', () => {
    return HttpResponse.json({ leases: [] })
  }),

  http.get('/api/bridges/macs', () => {
    return HttpResponse.json({ macs: [] })
  }),

  http.get('/api/routes', () => {
    return HttpResponse.json({ ipv4: [], ipv6: [] })
  }),

  http.get('/api/routes/kernel', () => {
    return HttpResponse.json({ routes: [] })
  }),

  http.get('/api/dhcp/leases', () => {
    return HttpResponse.json({ leases: [] })
  }),

  http.get('/api/dhcpv6/leases', () => {
    return HttpResponse.json({ leases: [] })
  }),

  http.get('/api/neighbors/:family', () => {
    return HttpResponse.json({ neighbors: [] })
  }),

  http.get('/api/service/ntp/status', () => {
    return HttpResponse.json({ state: 'synced', source: 'time.example.net', sources: [] })
  }),

  http.get('/api/service/dns/dynamic/status', () => {
    return HttpResponse.json({ results: [] })
  }),

  http.get('/api/service/dns/forwarding/status', () => {
    return HttpResponse.json({ entries: 0, maxEntries: 10000, size: '0.00 kbytes' })
  }),

  http.get('/api/service/lldp/neighbors', () => {
    return HttpResponse.json({ neighbors: [] })
  }),

  http.get('/api/system/connections', () => {
    return HttpResponse.json({ count: 0 })
  }),

  http.get('/api/service/ssh/host-keys', () => {
    return HttpResponse.json({ keys: [] })
  }),

  http.get('/api/logs', () => {
    return HttpResponse.json({ lines: [], truncated: false })
  }),

  // Fetched by every page with an image field.
  http.get('/api/container/images', () => {
    return HttpResponse.json({ images: [] })
  }),

  http.get('/api/container/states', () => {
    return HttpResponse.json({ containers: [] })
  }),

  http.get('/api/vpn/dmvpn/peers', () => HttpResponse.json({ peers: [] })),

  http.get('/api/vpn/ipsec/tunnels', () => {
    return HttpResponse.json({ tunnels: [] })
  }),

  http.get('/api/vpn/users/:server', () => {
    return HttpResponse.json({ running: true, users: [] })
  }),

  http.get('/api/protocols/bfd/sessions', () => {
    return HttpResponse.json({ sessions: [] })
  }),

  http.get('/api/protocols/igmp-proxy/status', () => {
    return HttpResponse.json({ running: true, interfaces: [], groups: [] })
  }),

  http.get('/api/protocols/:version/status', () => {
    return HttpResponse.json({ running: true, neighbors: [], rendezvousPoints: [], groups: [] })
  }),

  http.get('/api/protocols/rpki/connections', () => {
    return HttpResponse.json({ connected: [] })
  }),

  http.get('/api/protocols/ldp/labels', () => {
    return HttpResponse.json({ count: 0 })
  }),

  http.get('/api/protocols/srv6/locators', () => {
    return HttpResponse.json({ locators: [] })
  }),

  http.get('/api/access-addresses', () => {
    // The browser reaches the app through an interface that no test has, so that nothing asks about it.
    return HttpResponse.json({
      client: '198.18.255.9',
      clientRoute: '198.18.255.0/24',
      clientGateways: [],
      clientInterface: 'mgmt0',
      apiReach: 'local',
      apiPort: 443,
      gateways: [],
      incomplete: false,
      proxied: false,
    })
  }),

  http.get('/api/protocols/:protocol/neighbors', () => {
    return HttpResponse.json({ neighbors: [] })
  }),

  // Fetched by the lists of certificates and CAs.
  http.get('/api/pki/expiry', () => {
    return HttpResponse.json({ certificates: [], cas: [] })
  }),

  // Tells the container pages which container the app runs in.
  http.get('/api/system/self-upgrade', () => {
    return HttpResponse.json({ enabled: false })
  }),
]
