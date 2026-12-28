import { expect, it } from 'vitest'
import { endpointOrder, translationRows } from './natTranslations'

it('orders endpoints by the numbers of their address, then by port', () => {
  const sorted = ['192.0.2.9', '192.0.2.9:443', '192.0.2.9:51544', '192.0.2.10:80', '223.255.255.255:65535', 'something new']
  expect([...sorted].reverse().sort((a, b) => endpointOrder(a) - endpointOrder(b))).toEqual(sorted)
  expect(endpointOrder('192.0.2.9:http')).toBe(endpointOrder(''))
})

it('gives translations that look the same different keys', () => {
  const translation = { protocol: 'icmp', state: '', source: '192.0.2.9', destination: '198.51.100.7', translatedSource: '203.0.113.1' }
  expect(translationRows([translation, translation]).map(({ index }) => index)).toEqual([0, 1])
})
