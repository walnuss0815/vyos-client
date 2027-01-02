import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { matchPath } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import App from '../App'
import { renderWithProviders } from '../test/testUtils'
import { search, searchIndex } from './search'
import { entryPages } from './searchEntries'
import { areaOf, OTHER_WORDS, searchPages } from './searchPages'

const captured = vi.hoisted(() => ({ routes: undefined as unknown }))
vi.mock('react-router-dom', async (load) => ({
  ...(await load<object>()),
  Routes: ({ children }: { children: ReactNode }) => {
    captured.routes = children
    return null
  },
}))

type RouteElement = ReactElement<{ path?: string; index?: boolean; element?: ReactElement<{ to?: string }>; children?: ReactNode }>

/** The addresses of all routes with a page, without redirects. */
function addresses(routes: ReactNode, parent = ''): string[] {
  return Children.toArray(routes).flatMap((route) => {
    if (!isValidElement(route)) return []
    const { path = '', element, children } = (route as RouteElement).props
    const address = path.startsWith('/') ? path : path ? `${parent}/${path}` : parent
    if (children) return addresses(children, address === '/' ? '' : address)
    return element?.props.to ? [] : [address || '/']
  })
}

renderWithProviders(<App />)
const all = addresses(captured.routes as ReactNode).filter((address) => !['/login', '/*'].includes(address))
const found = searchPages.map(({ to }) => to)

/** The titles of the pages for `query`. */
const titles = (query: string) => search(searchIndex(searchPages), query)[0]?.results.map(({ title }) => title)

it('finds every page of the app', () => {
  expect(all.length).toBeGreaterThan(60)
  expect(all.filter((address) => !address.includes(':')).filter((address) => !found.includes(address))).toEqual([])
})

it('finds every page of an entry', () => {
  const pages = entryPages.map((page) => page.replace(/\$\d/g, 'x'))
  const missing = all
    .filter((address) => address.includes(':'))
    .filter((address) => !pages.some((page) => matchPath(address, page)))
  // The files are not in the configuration.
  expect(missing).toEqual(['/files/:top/*'])
})

it('only leads to pages that exist', () => {
  const exists = (address: string) => all.some((route) => matchPath(route, address.replace(/[?#].*/, '')))
  expect([...found, ...entryPages].filter((address) => !exists(address))).toEqual([])
  expect(new Set(found).size).toBe(found.length)
  expect(Object.keys(OTHER_WORDS).filter((address) => !found.includes(address))).toEqual([])
})

it.each([
  ['destination', 'NAT › Destination'],
  ['nat dest', 'NAT › Destination'],
  ['port forwarding', 'NAT › Destination'],
  ['Masquerade', 'NAT › Source'],
  ['reboot', 'System › Power'],
  ['broker', 'Interfaces › Tunnels'],
  ['leases dhcpv6', 'DHCPv6 server › Leases'],
  ['ssh', 'Service › SSH'],
  ['dashboard', 'Dashboard'],
  ['import', 'Config Tree › Import'],
  ['lte', 'Interfaces › Mobile'],
  ['netflow', 'System › Traffic Export'],
])('finds "%s"', (query, title) => {
  expect(titles(query)[0]).toBe(title)
})

it.each(['conntrack', 'sessions', 'connections'])('finds both lists of connections by "%s"', (query) => {
  expect(titles(query)).toEqual(expect.arrayContaining(['Diagnostics › Connections', 'NAT › Translations']))
})

it.each([
  ['neighbors', ['Interfaces › Neighbors', 'Interfaces › Fixed Neighbors']],
  ['arp', ['Interfaces › Neighbors', 'Interfaces › Fixed Neighbors']],
  ['neighbor proxy', ['Interfaces › Fixed Neighbors']],
  ['make fixed', ['Interfaces › Neighbors']],
])('finds the live and the fixed neighbors by "%s"', (query, pages) => {
  expect(titles(query)).toEqual(expect.arrayContaining(pages))
})

it('finds other words only by their start', () => {
  expect(titles('vlan')).toEqual(['Interfaces › Ethernet', 'Interfaces › Bridge', 'Firewall › Rulesets'])
  expect(titles('runk')).toBeUndefined()
})

it('finds all tabs of an area by its name', () => {
  expect(titles('firewall')).toEqual([
    'Firewall › Zones',
    'Firewall › Rulesets',
    'Firewall › Groups',
    'Firewall › Global Options',
    'Firewall › Flowtables',
  ])
})

it('names the area of an address', () => {
  expect(areaOf('/service/dhcp-server/networks/LAN')).toBe('DHCP server')
  expect(areaOf('/service/dhcp-relay#dhcpv6-relay')).toBe('DHCP relay')
  expect(areaOf('/nat/source')).toBe('NAT')
  expect(areaOf('/config-tree/tree#/a')).toBe('Config Tree')
})
