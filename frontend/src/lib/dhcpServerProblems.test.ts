import { expect, it } from 'vitest'
import { dhcpServerProblems } from './dhcpServerProblems'

const problems = (server: object) => dhcpServerProblems({ 'dhcp-server': server })
const off = { disable: {} }

it('finds nothing wrong with a server that is off, paused or complete', () => {
  expect(dhcpServerProblems(undefined)).toEqual([])
  expect(problems({ ...off, 'shared-network-name': { LAN: off } })).toEqual([])
  expect(
    problems({
      'client-class': { a: off, b: {} },
      'shared-network-name': { LAN: off, WIFI: { subnet: { '192.0.2.0/24': { 'client-class': 'a' } } } },
    }),
  ).toEqual([])
})

it('needs a network and a class that are not disabled', () => {
  expect(problems({ 'shared-network-name': { LAN: off }, 'client-class': { a: off } })).toEqual([
    expect.stringMatching(/^All DHCP networks are disabled/),
    expect.stringMatching(/^All client classes are disabled/),
  ])
})

it('names what uses a class or key that is gone', () => {
  const subnet = { 'client-class': 'x', range: { 0: { 'client-class': 'y' }, 1: {} } }
  expect(
    problems({
      'shared-network-name': { LAN: { subnet: { '192.0.2.0/24': subnet } } },
      'dynamic-dns-update': { 'tsig-key': { a: {} }, 'reverse-domain': { 'b.': { 'key-name': 'a' }, 'c.': { 'key-name': 'd' } } },
    }),
  ).toEqual([
    "Subnet 192.0.2.0/24 is for the client class x, which doesn't exist.",
    "Range 0 of subnet 192.0.2.0/24 is for the client class y, which doesn't exist.",
    "The DNS zone c. uses the key d, which doesn't exist.",
  ])
})
