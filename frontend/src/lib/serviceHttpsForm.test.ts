import { expect, it } from 'vitest'
import { httpsApiKeyToOps, httpsToOps, parseHttps, parseHttpsApiKeys } from './serviceHttpsForm'

const PATH = ['service', 'https']
const NODE = {
  api: {
    keys: { id: { app: { key: '••••••••' }, broken: {} } },
    rest: { strict: {} },
    graphql: { authentication: { type: 'token' }, cors: { 'allow-origin': 'https://example.com' } },
  },
  'allow-client': { address: ['192.0.2.0/24'] },
  certificates: { certificate: 'web' },
  'tls-version': '1.3',
}

it('reads the settings and keys', () => {
  expect(parseHttps(undefined).enabled).toBe(false)
  expect(parseHttps(NODE)).toMatchObject({
    enabled: true,
    port: '',
    restStrict: true,
    graphql: true,
    graphqlAuthType: 'token',
    graphqlCorsAllowOrigins: ['https://example.com'],
    allowClientAddresses: ['192.0.2.0/24'],
    certificate: 'web',
    tlsVersions: ['1.3'],
  })
  expect(parseHttpsApiKeys(NODE)).toEqual([
    { name: 'app', hasKey: true },
    { name: 'broken', hasKey: false },
  ])
})

it('queues only what changed', () => {
  const before = parseHttps(NODE)
  expect(httpsToOps(before, before)).toEqual([])
  expect(httpsToOps(before, { ...before, port: '8443', restStrict: false, tlsVersions: ['1.2', '1.3'] })).toEqual([
    { op: 'set', path: [...PATH, 'port'], value: '8443' },
    { op: 'set', path: [...PATH, 'tls-version'], value: '1.2', additive: true },
    // Without its `rest` node, the REST API that this app uses would be off.
    { op: 'delete', path: [...PATH, 'api', 'rest', 'strict'] },
  ])
})

it('switches GraphQL off as a whole, even with edited options', () => {
  const before = parseHttps(NODE)
  expect(httpsToOps(before, { ...before, graphql: false, graphqlExpiration: '60' })).toEqual([
    { op: 'delete', path: [...PATH, 'api', 'graphql'] },
  ])
})

it('sets a key only if one was entered', () => {
  const path = [...PATH, 'api', 'keys', 'id', 'app', 'key']
  expect(httpsApiKeyToOps('app', undefined)).toEqual([])
  expect(httpsApiKeyToOps('app', 'abc')).toEqual([{ op: 'set', path, value: 'abc' }])
})
