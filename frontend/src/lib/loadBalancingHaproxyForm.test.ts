import { describe, expect, it } from 'vitest'
import {
  BLANK_HAPROXY_BACKEND,
  BLANK_HAPROXY_SERVICE,
  describeHaproxyRule,
  haproxyBackendToOps,
  haproxyPathError,
  haproxyProblems,
  haproxyServiceToOps,
  haproxySettingsToOps,
  haproxyUriError,
  isWrongMode,
  newHaproxyRule,
  newHaproxyServer,
  parseHaproxyBackends,
  parseHaproxyServices,
  parseHaproxySettings,
  servicesUsing,
} from './loadBalancingHaproxyForm'

const TREE = {
  haproxy: {
    'global-parameters': { 'tls-version-min': '1.2', logging: { facility: { local0: { level: 'info' } } } },
    service: {
      web: {
        port: '443',
        backend: 'app',
        'listen-address': { '192.0.2.1': { 'accept-proxy': {} } },
        logging: { facility: { local0: {} } },
        rule: {
          '10': {
            'domain-name': ['a.example.com', 'b.example.com'],
            'wildcard-domain': {},
            ssl: 'ssl-fc-sni',
            'url-path': { begin: '/a', end: '/z', exact: '/b' },
            set: { backend: 'other', 'redirect-location': '/c' },
          },
        },
        'http-compression': { algorithm: 'gzip', 'mime-type': 'text/html' },
      },
    },
    backend: {
      app: {
        'http-check': { uri: '/health', expect: { status: '200' } },
        'http-server-close': {},
        ssl: { 'checks-only': {}, 'no-verify': {} },
        server: { a: { address: '192.0.2.5', port: '80', check: { port: '81' } }, b: { address: '192.0.2.6', port: '80', check: {} } },
        rule: { '1': { 'domain-name': 'a.example.com', set: { server: 'a' } } },
      },
    },
  },
}
const path = (...rest: string[]) => ['load-balancing', 'haproxy', ...rest]
const [web] = parseHaproxyServices(TREE)
const [app] = parseHaproxyBackends(TREE)

describe('services', () => {
  it('queues nothing for an unchanged service', () => expect(haproxyServiceToOps(web, web)).toEqual([]))

  it('shows everything that a rule does', () => {
    expect(describeHaproxyRule(web.rules[0])).toBe('*.a.example.com, *.b.example.com, /a*, */z, /b → other, redirect to /c')
    expect(describeHaproxyRule(newHaproxyRule('10'))).toBe('nothing → default')
  })

  it('adds a service with its lists in one go', () => {
    expect(
      haproxyServiceToOps(undefined, {
        ...BLANK_HAPROXY_SERVICE,
        name: 'web',
        port: '80',
        backends: ['app'],
        listeners: [{ address: '192.0.2.1', acceptProxy: false }],
        rules: [{ ...newHaproxyRule('10'), pathBegin: ['/a'], target: 'app' }],
        headers: [{ name: 'X-A', value: 'b' }],
      }),
    ).toEqual([
      { op: 'set', path: path('service', 'web', 'port'), value: '80' },
      { op: 'set', path: path('service', 'web', 'backend'), value: 'app', additive: true },
      { op: 'set', path: path('service', 'web', 'listen-address', '192.0.2.1') },
      { op: 'set', path: path('service', 'web', 'http-response-headers', 'X-A', 'value'), value: 'b' },
      { op: 'set', path: path('service', 'web', 'rule', '10', 'url-path', 'begin'), value: '/a', additive: true },
      { op: 'set', path: path('service', 'web', 'rule', '10', 'set', 'backend'), value: 'app' },
    ])
  })

  it('leaves no empty nodes that VyOS fails with', () => {
    expect(haproxyServiceToOps(web, { ...web, logs: [], compression: '', compressedTypes: [] })).toEqual([
      { op: 'delete', path: path('service', 'web', 'http-compression') },
      { op: 'delete', path: path('service', 'web', 'logging') },
    ])
  })

  it('replaces the log facility', () => {
    expect(haproxyServiceToOps(web, { ...web, logs: [{ facility: 'user', level: 'info' }] })).toEqual([
      { op: 'delete', path: path('service', 'web', 'logging', 'facility', 'local0') },
      { op: 'set', path: path('service', 'web', 'logging', 'facility', 'user', 'level'), value: 'info' },
    ])
  })
})

describe('backends', () => {
  it('queues nothing for an unchanged backend', () => expect(haproxyBackendToOps(app, app)).toEqual([]))

  it('reads a check without a port of its own', () => {
    expect(app.servers).toMatchObject([
      { name: 'a', check: true, checkPort: '81' },
      { name: 'b', check: true, checkPort: '' },
    ])
  })

  it('adds a backend with a server', () => {
    const server = { ...newHaproxyServer(), name: 'a', address: '192.0.2.5', port: '80', check: true }
    expect(haproxyBackendToOps(undefined, { ...BLANK_HAPROXY_BACKEND, name: 'app', servers: [server] })).toEqual([
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'address'), value: '192.0.2.5' },
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'port'), value: '80' },
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'check') },
    ])
  })

  it('removes checks as a whole, because an empty one still checks', () => {
    const servers = app.servers.map((server) => ({ ...server, check: false }))
    expect(haproxyBackendToOps(app, { ...app, httpCheck: false, servers })).toEqual([
      { op: 'delete', path: path('backend', 'app', 'http-check') },
      { op: 'delete', path: path('backend', 'app', 'server', 'a', 'check') },
      { op: 'delete', path: path('backend', 'app', 'server', 'b', 'check') },
    ])
  })

  it('removes the option for health checks with the encryption that it belongs to', () => {
    expect(haproxyBackendToOps(app, { ...app, noVerify: false })).toEqual([
      { op: 'delete', path: path('backend', 'app', 'ssl', 'no-verify') },
      { op: 'delete', path: path('backend', 'app', 'ssl', 'checks-only') },
    ])
  })

  it('drops closing connections in tcp mode', () => {
    expect(haproxyBackendToOps(app, { ...app, mode: 'tcp' })).toEqual([
      { op: 'set', path: path('backend', 'app', 'mode'), value: 'tcp' },
      { op: 'delete', path: path('backend', 'app', 'http-server-close') },
    ])
  })
})

describe('services and backends together', () => {
  it('finds the users of a backend, also in rules', () => {
    expect(servicesUsing('app', [web])).toEqual([web])
    expect(servicesUsing('other', [web])).toEqual([web])
    expect(servicesUsing('unused', [web])).toEqual([])
    expect(servicesUsing('app', [{ ...web, queued: 'deleted' }])).toEqual([])
  })

  it('knows which modes fit', () => {
    expect(isWrongMode({ mode: '' }, { mode: 'tcp' })).toBe(true)
    expect(isWrongMode({ mode: 'tcp' }, { mode: '' })).toBe(false)
    expect(isWrongMode({ mode: 'tcp' }, { mode: 'tcp' })).toBe(false)
  })

  it('needs a service and a backend as soon as anything is set', () => {
    expect(haproxyProblems({})).toEqual([])
    expect(haproxyProblems(TREE)).toEqual([])
    expect(haproxyProblems({ haproxy: {} })).toHaveLength(2)
    expect(haproxyProblems({ haproxy: { service: { web: {} }, backend: {} } })).toHaveLength(1)
  })
})

it('changes the settings', () => {
  const settings = parseHaproxySettings(TREE)
  expect(haproxySettingsToOps(settings, { ...settings, vrf: 'red', tlsVersion: '', logs: [] })).toEqual([
    { op: 'delete', path: path('global-parameters', 'tls-version-min') },
    { op: 'set', path: path('vrf'), value: 'red' },
    { op: 'delete', path: path('global-parameters', 'logging') },
  ])
})

it('checks paths', () => {
  expect(haproxyPathError('/a-b/c.html')).toBeUndefined()
  for (const invalid of ['a', '/', '/a b', '/ä']) expect(haproxyPathError(invalid)).toBeDefined()
  for (const valid of ['', '/', '/health?full=1']) expect(haproxyUriError(valid)).toBeUndefined()
  expect(haproxyUriError('health')).toBeDefined()
})
