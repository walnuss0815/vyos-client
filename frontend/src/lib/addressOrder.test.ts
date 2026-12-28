import { expect, it } from 'vitest'
import { sortByAddress } from './addressOrder'

it('sorts by number, IPv4 before IPv6 and unknown text last', () => {
  const sorted = ['new', 'fe80::1', '2001:db8::100', '2001:db8::20', '::1', '192.0.2.100', '2001:db8:0:100::/56', '192.0.2.20']
  const rows = sortByAddress(sorted.map((address) => ({ address })))
  expect(rows.map(({ address }) => address)).toEqual([
    '192.0.2.20',
    '192.0.2.100',
    '::1',
    '2001:db8::20',
    '2001:db8::100',
    '2001:db8:0:100::/56',
    'fe80::1',
    'new',
  ])
  expect(rows.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
})
