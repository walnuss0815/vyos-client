import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { accessDeleteWarning, carriesClient, mayCarryClient } from '../lib/accessRoutes'
import { dhcpAccessWarning } from '../lib/dhcpAccess'
import { arpWarning } from '../lib/fixedArpForm'
import { accessThrough } from '../lib/haVrrpForm'
import { staticCarriesApp } from '../lib/natWarnings'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import { useAccessAddresses } from './useAccessAddresses'
import { useConnectionWarnings } from './useConnectionWarnings'

/** The router: 192.0.2.1 on eth0, 198.51.100.1 on eth1, and 127.0.0.1 on lo. */
const INTERFACES = { ethernet: { eth0: {}, eth1: {} }, loopback: { lo: {} } }
const live = (name: string, address: string) => ({ name, addresses: [{ family: 'inet', address, prefixLen: 24, scope: 'global' }] })

/** What an area does: it names the connection, asks in general terms, has a note without a question, or nothing. */
const textKind = (text: string | false | undefined, known: RegExp) => (!text ? 'silent' : known.test(text) ? 'known' : 'general')

const vrrpGroup = (address: string) => ({ disabled: false, addresses: [{ address, interface: '' }], excludedAddresses: [] })

/** Each area with two things: one that the user of the table below needs, and another one. */
function Areas() {
  const warnings = useConnectionWarnings(INTERFACES)
  const access = useAccessAddresses()
  if (warnings.loading || access.isLoading) return null

  const route = (destination: string, isElsewhere: boolean) =>
    !isElsewhere && carriesClient(destination, access)
      ? textKind(accessDeleteWarning(access), /your own device \(203\.0\.113\.7\)/)
      : mayCarryClient(destination, access, isElsewhere)
        ? 'general'
        : 'silent'
  const areas = {
    interfaces: ['eth0', 'eth1', 'lo'].map((name) => textKind(warnings.delete(name), /You are connected/)),
    routes: ['203.0.113.0/24', '10.0.0.0/8'].map((destination) => route(destination, false)),
    vrfRoutes: ['203.0.113.0/24', '10.0.0.0/8'].map((destination) => route(destination, true)),
    dhcp: ['203.0.113.0/24', '10.0.0.0/8'].map((subnet) => textKind(dhcpAccessWarning(access.client, [subnet]), /Your own device/)),
    arp: ['203.0.113.7', '172.20.0.2'].map((address) => textKind(arpWarning(address, access), /address of your own device/)),
    vrrp: ['192.0.2.1/24', '192.0.2.254/24'].map(
      (address) => ({ yes: 'known', maybe: 'general', tunnel: 'note', no: 'silent' })[accessThrough(vrrpGroup(address), access.host)],
    ),
    nat: ['192.0.2.1', '192.0.2.254'].map((address) => (staticCarriesApp(address, window.location) ? 'general' : 'silent')),
  }
  return <pre>{JSON.stringify(Object.fromEntries(Object.entries(areas).map(([area, kinds]) => [area, kinds.join(', ')])))}</pre>
}

const CERTAIN = { client: '203.0.113.7', clientRoute: '203.0.113.0/24', clientInterface: 'eth0', proxied: false }
const LOOPBACK = { client: '127.0.0.1', clientRoute: '0.0.0.0/0', proxied: false }
const PROXY = { client: '172.20.0.2', clientRoute: '172.20.0.0/24', proxied: true }
const VRF = { client: '203.0.113.7', clientRoute: '203.0.113.0/24', proxied: false }

const KNOWN = {
  interfaces: 'known, silent, silent',
  routes: 'known, silent',
  vrfRoutes: 'silent, silent',
  dhcp: 'known, silent',
  arp: 'known, silent',
  vrrp: 'known, silent',
  nat: 'general, silent',
}
const UNKNOWN = {
  interfaces: 'general, general, general',
  routes: 'general, general',
  vrfRoutes: 'general, general',
  dhcp: 'general, general',
  arp: 'general, general',
  vrrp: 'general, general',
  nat: 'general, general',
}

describe('what the areas do for the same user', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each<[string, string, object | undefined, typeof KNOWN]>([
    ['the address of the own interface', '192.0.2.1', CERTAIN, KNOWN],
    ['the address of another interface', '198.51.100.1', CERTAIN, { ...KNOWN, interfaces: 'known, known, silent', vrrp: 'silent, silent', nat: 'silent, silent' }],
    ['a name', 'router.example.net', CERTAIN, { ...KNOWN, vrrp: 'general, general', nat: 'general, general' }],
    ['localhost', 'localhost', LOOPBACK, { ...UNKNOWN, vrrp: 'note, note' }],
    ['127.0.0.1', '127.0.0.1', LOOPBACK, { ...UNKNOWN, vrrp: 'note, note' }],
    ['::1', '[::1]', { ...LOOPBACK, client: '::1' }, { ...UNKNOWN, vrrp: 'note, note' }],
    ['a name, through a proxy', 'router.example.net', PROXY, UNKNOWN],
    ['a router with VRFs', '192.0.2.1', VRF, { ...KNOWN, interfaces: 'known, general, general', routes: 'general, silent', vrfRoutes: 'general, silent' }],
    ['a name, if the addresses fail to load', 'router.example.net', undefined, UNKNOWN],
  ])('%s', async (_, host, access, expected) => {
    vi.stubGlobal('location', new URL(`https://${host}/`))
    server.use(
      http.get('/api/interfaces', () =>
        HttpResponse.json({ interfaces: [live('eth0', '192.0.2.1'), live('eth1', '198.51.100.1'), live('lo', '127.0.0.1'), live('lo', '::1')] }),
      ),
      http.get('/api/access-addresses', () =>
        access
          ? HttpResponse.json({ clientGateways: [], gateways: [], incomplete: false, ...access })
          : HttpResponse.json({ error: 'unreachable' }, { status: 502 }),
      ),
    )
    renderWithProviders(<Areas />)
    expect(JSON.parse((await screen.findByText(/interfaces/)).textContent)).toEqual(expected)
  })
})
