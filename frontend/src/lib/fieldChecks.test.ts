import { describe, expect, it } from 'vitest'
import { descriptionError, ipv4Error, portError, portListError } from './fieldChecks'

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
    expect(descriptionError('x'.repeat(256))).toMatch(/too long/i)
    expect(descriptionError('ü'.repeat(128))).toMatch(/too long/i)
  })

  it('rejects a single quote', () => {
    expect(descriptionError("Anna's laptop")).toMatch(/single quote/)
  })
})
