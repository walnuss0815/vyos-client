import { describe, expect, it } from 'vitest'
import {
  cidrError,
  descriptionError,
  hostAddressError,
  ipAddressError,
  ipv4Error,
  ipv6Error,
  listenAddressError,
  networkError,
  newNameError,
  numberError,
  onePerFamilyError,
  portError,
  portListError,
  prefixError,
  targetError,
} from './fieldChecks'

// What VyOS accepts and rejects was tried out on a router.

describe('ipv4Error', () => {
  it.each(['', '192.0.2.5', '192.0.2.5/32', '192.0.2.0/24', '0.0.0.0/0', ' 192.0.2.5 '])('accepts "%s"', (value) => {
    expect(ipv4Error(value)).toBeUndefined()
  })

  it.each(['!192.0.2.5', '!192.0.2.0/24', '192.0.2.5-192.0.2.9', '192.0.2.5-192.0.2.5', '!192.0.2.5-192.0.2.9'])(
    'accepts "%s" only with the options for it',
    (value) => {
      expect(ipv4Error(value, { range: true, negate: true })).toBeUndefined()
      expect(ipv4Error(value)).toMatch(/^Enter an address or a prefix/)
    },
  )

  it.each([
    '192.0.2',
    '192.0.2.256',
    '192.0.2.0/33',
    '192.0.2.0/024',
    '192.0.2.9-192.0.2.5',
    '192.0.2.5 - 192.0.2.9',
    '192.0.2.5,192.0.2.6',
    '! 192.0.2.5',
    '!',
    'masquerade',
  ])('rejects "%s"', (value) => {
    expect(ipv4Error(value, { range: true, negate: true })).toMatch(/^Enter an address, a range or a prefix/)
  })

  it.each([
    ['192.168.1.5/24', '192.168.1.0/24'],
    ['172.20.0.1/12', '172.16.0.0/12'],
    ['255.255.255.255/1', '128.0.0.0/1'],
  ])('names the network of %s', (value, network) => {
    expect(ipv4Error(value)).toBe(`Use ${network} for the whole network.`)
  })
})

describe('ipv6Error', () => {
  it.each(['', '2001:db8::1', '2001:DB8::/32', '::/0', '::1/128', ' fe80::1 ', '::ffff:192.0.2.1'])(
    'accepts "%s"',
    (value) => {
      expect(ipv6Error(value)).toBeUndefined()
    },
  )

  it.each(['192.0.2.1', 'example.com', '2001:db8', '2001:db8::/129', '2001:db8::/', '2001:db8::1/64/1', '::1]:80/[::'])(
    'rejects "%s"',
    (value) => {
      expect(ipv6Error(value)).toMatch(/^Enter an address or a prefix/)
    },
  )
})

it.each([
  ['2001:db8::1/32', '2001:db8::/32'],
  ['2001:db8:ffff:ffff::1/47', '2001:db8:fffe::/47'],
  ['2001:DB8:0:0:1:2:3:4/64', '2001:db8::/64'],
  ['::1/0', '::/0'],
])('names the network of %s', (value, network) => {
  expect(ipv6Error(value)).toBe(`Use ${network} for the whole network.`)
})

describe('ipAddressError', () => {
  it.each(['', '192.0.2.1', '2001:db8::1'])('accepts "%s"', (value) => {
    expect(ipAddressError(value)).toBeUndefined()
  })

  it.each(['192.0.2.0/24', '2001:db8::/32', 'example.com'])('rejects "%s"', (value) => {
    expect(ipAddressError(value)).toMatch(/^Enter an address/)
  })
})

describe('numberError', () => {
  it.each(['', '1', '10', ' 5 '])('accepts "%s"', (value) => {
    expect(numberError(value, 1, 10)).toBeUndefined()
  })

  it.each(['0', '11', '-1', '1.5', 'x'])('rejects "%s"', (value) => {
    expect(numberError(value, 1, 10)).toBe('Enter a number from 1 to 10.')
  })
})

describe('portError', () => {
  it.each(['', '1', '65535', '80-90', '80-80', '00080', 'http', 'iso-tsap'])('accepts "%s"', (value) => {
    expect(portError(value)).toBeUndefined()
  })

  it.each(['0', '65536', '90-80', '80-', '80:90', '80,443', '!80', 'my port'])('rejects "%s"', (value) => {
    expect(portError(value)).toMatch(/^Enter a port/)
  })
})

describe('portListError', () => {
  it.each(['', '80', '!80', '80,443', '!80,443', 'http,8000-8010', '!http'])('accepts "%s"', (value) => {
    expect(portListError(value)).toBeUndefined()
  })

  it.each(['0', '80,', '80, 443', '80,!443', '80,65536', '!'])('rejects "%s"', (value) => {
    expect(portListError(value)).toMatch(/^Enter ports/)
  })
})

describe('descriptionError', () => {
  it('accepts up to 255 bytes', () => {
    expect(descriptionError('x'.repeat(255))).toBeUndefined()
    expect(descriptionError('x'.repeat(256))).toMatch(/^Enter at most/)
    expect(descriptionError('ü'.repeat(128))).toMatch(/^Enter at most/)
  })

  it('rejects a single quote', () => {
    expect(descriptionError("Anna's laptop")).toMatch(/single quote/)
  })
})

describe('hostAddressError', () => {
  it.each(['', '192.0.2.1', '192.0.2.1/24', '192.0.2.0/31', '192.0.2.1/32', '2001:db8::1', '2001:db8::1/64'])(
    'accepts "%s"',
    (value) => {
      expect(hostAddressError(value)).toBeUndefined()
    },
  )
  it.each(['/24', '192.0.2.1/', '192.0.2.1/33', '192.0.2.1/24/1', '2001:db8::1/129', 'eth0'])('rejects %s', (value) => {
    expect(hostAddressError(value)).toMatch(/enter an address like/i)
  })
  it('rejects a whole network', () => {
    expect(hostAddressError('192.0.2.0/24')).toMatch(/whole network/)
  })
})

it('checks the name of a new entry', () => {
  const rows = [{ name: 'A' }, { name: 'B', queued: 'deleted' as const }]
  expect(newNameError(' ', rows)).toBe('Enter a name.')
  expect(newNameError('A', rows)).toBe('A already exists. Enter another one.')
  expect(newNameError('B', rows)).toMatch(/commit the deletion of B/i)
  expect(newNameError('C', rows)).toBeUndefined()
})

it('checks prefixes', () => {
  expect(prefixError('192.0.2.0/24', false)).toBeUndefined()
  expect(prefixError('0.0.0.0/0', false)).toBeUndefined()
  expect(prefixError('', false)).toBeUndefined()
  expect(prefixError('192.0.2.1', false)).toBe('Enter a prefix like 192.0.2.0/24.')
  expect(prefixError('192.0.2.1/24', false)).toBe('Use 192.0.2.0/24 for the whole network.')
  expect(prefixError('2001:db8::/32', true)).toBeUndefined()
  expect(prefixError('2001:db8::1', true)).toBe('Enter a prefix like 2001:db8::/32.')
})

it('accepts a prefix with an address in it only where VyOS does', () => {
  for (const value of ['', '192.0.2.1', '192.0.2.1/24', '192.0.2.0/24', '2001:db8::1/64']) {
    expect(cidrError(value)).toBeUndefined()
  }
  for (const value of ['192.0.2.1/33', '192.0.2.1/', '2001:db8::/129', 'lan']) expect(cidrError(value)).toBeDefined()
  expect(networkError('192.0.2.1/24')).toBe('Use 192.0.2.0/24 for the whole network.')
  expect(networkError('2001:db8::1/64')).toBe('Use 2001:db8::/64 for the whole network.')
})

it('checks the addresses that a service listens on', () => {
  expect(listenAddressError('fe80::1%eth0')).toBeUndefined()
  expect(listenAddressError('192.0.2.0/24')).toBeDefined()
  expect(onePerFamilyError(['192.0.2.1', '2001:db8::1'])).toBeUndefined()
  expect(onePerFamilyError(['192.0.2.1', '192.0.2.2'])).toBe('Enter at most one IPv4 and one IPv6 address.')
})

it('checks the target of a ping', () => {
  for (const value of ['', '192.0.2.1', ' 2001:db8::1 ', 'nas', 'web-1.example.com.', '_dns.example.com']) {
    expect(targetError(value)).toBeUndefined()
  }
  for (const value of ['-c', '--help', 'a b', 'a;b', '192.0.2.0/24', '2001:db8::1%eth0', '2001:db8::/32']) {
    expect(targetError(value)).toBeDefined()
  }
})
