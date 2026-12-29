import { describe, expect, it } from 'vitest'
import {
  addressWithoutLoginError,
  addressWithoutPortError,
  blankTarget,
  durationError,
  frrMetricsProblem,
  influxOrganizationError,
  influxTokenError,
  parseTelegraf,
  telegrafPath,
  telegrafToOps,
  webAddressError,
} from './serviceTelegrafForm'

const CONFIG = {
  influxdb: {
    url: 'https://influx.example.com',
    authentication: { organization: 'home', token: '••••••••' },
    tls: { insecure: {} },
  },
  loki: { url: 'http://192.0.2.30', authentication: { username: 'bob', password: '••••••••' } },
  prometheus: { input: { switch: { url: 'http://192.0.2.2/metrics', password: '••••••••' } } },
  'global-tag': { site: { value: 'office' }, 'api-key': { value: '••••••••' } },
  agent: { interval: '30s' },
}
const NONE = parseTelegraf(undefined)

describe('parseTelegraf', () => {
  it('reads the targets that are there, without their secrets', () => {
    const telegraf = parseTelegraf(CONFIG)
    expect(telegraf.influxdb).toMatchObject({
      organization: 'home',
      secret: undefined,
      isSet: { secret: true },
      noVerify: true,
    })
    expect(telegraf.loki).toMatchObject({ username: 'bob', isSet: { secret: true } })
    expect(telegraf.splunk).toBeUndefined()
    expect(telegraf.inputs).toMatchObject([{ name: 'switch', password: undefined, isSet: { password: true } }])
    expect(telegraf.tags).toEqual([
      { name: 'api-key', value: undefined },
      { name: 'site', value: 'office' },
    ])
    expect(JSON.stringify(telegraf)).not.toContain('••')
  })
})

describe('telegrafToOps', () => {
  const saved = parseTelegraf(CONFIG)

  it('queues nothing without a change', () => {
    expect(telegrafToOps(saved, structuredClone(saved))).toEqual([])
  })

  it('adds a target that needs no settings', () => {
    const after = { ...NONE, 'prometheus-client': blankTarget('prometheus-client') }
    expect(telegrafToOps(NONE, after)).toEqual([{ op: 'set', path: telegrafPath('prometheus-client') }])
  })

  it('removes a target as a whole', () => {
    expect(telegrafToOps(saved, { ...saved, influxdb: undefined })).toEqual([
      { op: 'delete', path: telegrafPath('influxdb') },
    ])
  })

  it('removes the login of Loki as a whole, because VyOS rejects the empty node', () => {
    const loki = { ...saved.loki!, username: '', secret: null }
    expect(telegrafToOps(saved, { ...saved, loki })).toEqual([
      { op: 'delete', path: telegrafPath('loki', 'authentication') },
    ])
    const withoutPassword = parseTelegraf({ loki: { url: 'http://192.0.2.30', authentication: { username: 'bob' } } })
    expect(
      telegrafToOps(withoutPassword, { ...withoutPassword, loki: { ...withoutPassword.loki!, username: '' } }),
    ).toEqual([{ op: 'delete', path: telegrafPath('loki', 'authentication') }])
  })

  it('keeps the passwords that are not edited', () => {
    const after = {
      ...saved,
      loki: { ...saved.loki!, username: 'eve' },
      inputs: [{ ...saved.inputs[0], url: 'http://192.0.2.3/metrics' }],
    }
    expect(telegrafToOps(saved, after)).toEqual([
      { op: 'set', path: telegrafPath('loki', 'authentication', 'username'), value: 'eve' },
      { op: 'set', path: telegrafPath('prometheus', 'input', 'switch', 'url'), value: 'http://192.0.2.3/metrics' },
    ])
  })

  it('changes tags, times and inputs', () => {
    const after = { ...saved, interval: '', debug: true, tags: [{ name: 'rack', value: '4' }], inputs: [] }
    expect(telegrafToOps(saved, after)).toEqual([
      { op: 'delete', path: telegrafPath('agent', 'interval') },
      { op: 'set', path: telegrafPath('agent', 'debug') },
      { op: 'delete', path: telegrafPath('prometheus', 'input', 'switch') },
      { op: 'delete', path: telegrafPath('global-tag', 'api-key') },
      { op: 'delete', path: telegrafPath('global-tag', 'site') },
      { op: 'set', path: telegrafPath('global-tag', 'rack', 'value'), value: '4' },
    ])
  })
})

describe('checks', () => {
  it.each([
    ['https://influx.example.com', undefined],
    ['http://[2001:db8::1]', undefined],
    ['http://192.0.2.1:8086', 'Enter the port in its own field.'],
    ['http://192.0.2.1/', 'Remove everything after the name of the server.'],
    ['http://bob:pw@192.0.2.1', 'Enter the login in its own fields.'],
    ['192.0.2.1', 'Enter an address like https://metrics.example.com.'],
    ['', undefined],
  ])('checks the address %s that gets a port', (url, error) => {
    expect(addressWithoutPortError(url, 'no path')).toBe(error)
  })

  it('allows a path for Loki', () => {
    expect(addressWithoutPortError('http://192.0.2.1/loki', 'path')).toBeUndefined()
  })

  it('checks other addresses', () => {
    expect(webAddressError('https://splunk.example.com:8088/services/collector')).toBeUndefined()
    expect(webAddressError('https://••••••••@example.com/')).toMatch(/again/)
    expect(addressWithoutLoginError('http://bob@192.0.2.1:9100/metrics')).toMatch(/own fields/)
    expect(addressWithoutLoginError('http://192.0.2.1:9100/metrics?a=b@c')).toBeUndefined()
  })

  it('checks times and what InfluxDB needs', () => {
    expect(durationError('0s')).toBeDefined()
    expect(durationError('0s', { zero: true })).toBeUndefined()
    expect(durationError('10')).toBeDefined()
    expect(influxTokenError(`${'a'.repeat(86)}==`)).toBeUndefined()
    expect(influxTokenError('abc')).toBeDefined()
    expect(influxOrganizationError('my-org')).toBeUndefined()
    expect(influxOrganizationError('org0')).toBeDefined()
  })
})

describe('frrMetricsProblem', () => {
  it('needs the FRR exporter in the same VRF', () => {
    const telegraf = { frrMetrics: true, vrf: '' }
    expect(frrMetricsProblem(telegraf, { enabled: false, vrf: '' })).toMatch(/which is off/)
    expect(frrMetricsProblem(telegraf, { enabled: true, vrf: 'mgmt' })).toMatch(/same VRF/)
    expect(frrMetricsProblem(telegraf, { enabled: true, vrf: '' })).toBeUndefined()
    expect(frrMetricsProblem({ frrMetrics: false, vrf: '' }, { enabled: false, vrf: '' })).toBeUndefined()
  })
})
