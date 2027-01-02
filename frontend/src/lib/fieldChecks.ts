import { ipv4ToInt } from './ipv4'
import { MASK_PLACEHOLDER } from './masking'
import type { Queued } from './queuedRows'

// Checks for the text of a form field. They return the error to show, or
// undefined. An empty field is fine: whether it is required is up to the
// form. Reject only what VyOS certainly rejects, or a valid configuration
// can't be edited anymore.

interface Ipv4Options {
  /** Also allows a range, such as 192.0.2.1-192.0.2.9. */
  range?: boolean
  /** Also allows "!" in front, for "everything but". */
  negate?: boolean
}

/** An IPv4 address or prefix. */
export function ipv4Error(input: string, { range = false, negate = false }: Ipv4Options = {}): string | undefined {
  const value = negate ? input.trim().replace(/^!/, '') : input.trim()
  if (input.trim() === '' || isAddress(value) || (range && isRange(value))) return
  const network = networkOf(value)
  if (network === value) return
  if (network) return `Use ${network} for the whole network.`
  return `Enter an address${range ? ', a range' : ''} or a prefix like 192.0.2.0/24.`
}

/** An IPv6 address or prefix. */
export function ipv6Error(input: string): string | undefined {
  const value = input.trim()
  if (value === '') return
  const [address, length, ...rest] = value.split('/')
  const validLength = length === undefined || (/^\d{1,3}$/.test(length) && Number(length) <= 128)
  const groups = ipv6Groups(address)
  if (rest.length > 0 || !validLength || !groups) return 'Enter an address or a prefix like 2001:db8::/32.'
  if (length === undefined) return
  const network = groups.map((group, i) => group & (0xffff0000 >> Math.min(16, Math.max(0, Number(length) - i * 16))))
  if (network.some((group, i) => group !== groups[i])) {
    return `Use ${shortIpv6(network.map((group) => group.toString(16)).join(':'))}/${length} for the whole network.`
  }
}

/** An IPv4 or IPv6 prefix, always with its length. */
export function prefixError(input: string, ipv6: boolean): string | undefined {
  const value = input.trim()
  if (value && !value.includes('/')) return `Enter a prefix like ${ipv6 ? '2001:db8::/32' : '192.0.2.0/24'}.`
  return ipv6 ? ipv6Error(value) : ipv4Error(value)
}

/** An address without a prefix length, of any family or a certain one. */
export function ipAddressError(input: string, family?: 'IPv4' | 'IPv6'): string | undefined {
  if (family && input.trim() && input.includes(':') !== (family === 'IPv6')) return `Enter an ${family} address.`
  if (input.includes('/') || (ipv4Error(input) && ipv6Error(input))) return 'Enter an address without a prefix length.'
}

/** An address that a service listens on. */
export function listenAddressError(input: string): string | undefined {
  // A link-local address names its interface: fe80::1%eth0.
  return ipAddressError(input.replace(/%.*/, ''))
}

/** For lists in which VyOS allows one address of each family. */
export function onePerFamilyError(addresses: string[]): string | undefined {
  const ipv6 = addresses.filter((address) => address.includes(':')).length
  if (ipv6 > 1 || addresses.length - ipv6 > 1) return 'Enter at most one IPv4 and one IPv6 address.'
}

/** An address or a whole network, of any family. */
export function networkError(input: string): string | undefined {
  return input.includes(':') ? ipv6Error(input) : ipv4Error(input)
}

/** Like networkError, where VyOS also accepts an address with a prefix
 * length, such as 192.0.2.1/24. */
export function cidrError(input: string): string | undefined {
  if (!isCidr(input.trim())) return 'Enter an address or a prefix like 192.0.2.0/24.'
}

/** An address that an interface can have, with or without a prefix length. */
export function hostAddressError(input: string): string | undefined {
  const value = input.trim()
  if (!isCidr(value)) return 'Enter an address like 192.0.2.1/24 or 2001:db8::1/64.'
  if (Number(value.split('/')[1]) < 31 && networkOf(value) === value) {
    return `${value} is the whole network. Enter an address in it.`
  }
}

/** A whole number in a range that includes both ends. */
export function numberError(input: string, from: number, to: number): string | undefined {
  const value = input.trim()
  if (value === '' || (/^\d+$/.test(value) && Number(value) >= from && Number(value) <= to)) return
  return `Enter a number from ${from} to ${to}.`
}

/** A port, a range of ports or the name of a service. */
export function portError(input: string): string | undefined {
  const value = input.trim()
  if (value === '' || isPort(value)) return
  return 'Enter a port from 1 to 65535, a range like 80-90 or a name like http.'
}

/** The name of a domain or host, or only its first part. */
export function domainError(input: string): string | undefined {
  const name = input.trim()
  if (name && !/^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(name)) return 'Use only letters, digits, dots and -.'
}

/** The address or name of a host to ping or trace. */
export function targetError(input: string): string | undefined {
  const target = input.trim()
  const valid = target.includes(':') ? !ipAddressError(target) : /^[\w.-]*$/.test(target) && !/^[-.]/.test(target)
  if (!valid) return 'Enter an address or a name, such as 192.0.2.1 or example.com.'
}

/** The name of a DHCP network or range. */
export function dhcpNameError(input: string): string | undefined {
  const name = input.trim()
  if (name && !/^[-_a-zA-Z0-9][\w\-.+]*$/.test(name)) return 'Use only letters, digits and - _ . +.'
}

export function macError(input: string): string | undefined {
  const mac = input.trim()
  if (mac && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) return 'Enter an address like 02:00:00:12:34:56.'
}

/** The ID that a device chose for DHCP. */
export function duidError(input: string): string | undefined {
  const duid = input.trim()
  if (duid && !/^([0-9a-f]{2}:){0,127}[0-9a-f]{2}$/i.test(duid)) {
    return 'Enter pairs of digits with colons, like 00:01:ab.'
  }
}

/** Ports as firewall and NAT rules match them: also several of them, and
 * with "!" in front everything but those. */
export function portListError(input: string): string | undefined {
  const value = input.trim()
  if (value === '' || value.replace(/^!/, '').split(',').every(isPort)) return
  return 'Enter ports from 1 to 65535, ranges or names, like 80,443,8000-8010 without spaces.'
}

/** The name of a new entry. `rows` are the existing ones. */
export function newNameError(input: string, rows: Queued<{ name: string }>[]): string | undefined {
  const name = input.trim()
  if (name === '') return 'Enter a name.'
  const existing = rows.find((row) => row.name === name)
  if (existing?.queued === 'deleted') return `Commit the deletion of ${name} before you use the name again.`
  if (existing) return `${name} already exists. Enter another one.`
}

export function descriptionError(input: string): string | undefined {
  // VyOS counts bytes, so an umlaut counts twice.
  if (new TextEncoder().encode(input.trim()).length > 255) return 'Enter at most 255 characters.'
  if (input.includes("'")) return "Leave out the single quote (')."
}

/** For an address whose login is hidden. The form may only keep it unchanged,
 * because nobody knows the login here: `saved` is the address as it was. */
export function hiddenLoginError(input: string, saved = ''): string | undefined {
  if (input.includes(MASK_PLACEHOLDER) && input.trim() !== saved)
    return 'Enter the user name and password again, or remove them with the @.'
}

/** VyOS doesn't accept quotes in any value. */
export function quotesError(input: string): string | undefined {
  if (/['"]/.test(input)) return "Leave out the quotes (' and \")."
}

function isCidr(text: string): boolean {
  const [address, length, ...rest] = text.split('/')
  if (text === '') return true
  const validLength = length === undefined || !numberError(length || '-', 0, address.includes(':') ? 128 : 32)
  return address !== '' && !ipAddressError(address) && rest.length === 0 && validLength
}

function isAddress(text: string): boolean {
  return !/\s/.test(text) && ipv4ToInt(text) !== undefined
}

function isRange(text: string): boolean {
  const ends = text.split('-')
  return ends.length === 2 && ends.every(isAddress) && ipv4ToInt(ends[0])! <= ipv4ToInt(ends[1])!
}

/** The eight numbers of an IPv6 address, or undefined if it isn't one. */
export function ipv6Groups(text: string): number[] | undefined {
  if (!text.includes(':') || !URL.canParse(`http://[${text}]`)) return
  const [start, end] = shortIpv6(text)
    .split('::')
    .map((part) => (part ? part.split(':').map((group) => parseInt(group, 16)) : []))
  return end ? [...start, ...Array<number>(8 - start.length - end.length).fill(0), ...end] : start
}

/** An IPv6 address as browsers write it: in lower case and without zeros. */
function shortIpv6(address: string): string {
  return new URL(`http://[${address}]`).hostname.slice(1, -1)
}

/** The network that `text`, an address with a prefix length, is in. */
function networkOf(text: string): string | undefined {
  const match = /^([\d.]+)\/(\d{1,2})$/.exec(text)
  const value = match && ipv4ToInt(match[1])
  const length = Number(match?.[2])
  if (value == null || length > 32) return
  const network = value - (value % 2 ** (32 - length))
  return `${[24, 16, 8, 0].map((bits) => Math.floor(network / 2 ** bits) % 256).join('.')}/${length}`
}

function isPort(text: string): boolean {
  const numbers = /^(\d+)(?:-(\d+))?$/.exec(text)
  // Which names exist is only known on the router.
  if (!numbers) return /^[^\s,!]*[a-z][^\s,!]*$/i.test(text)
  const from = Number(numbers[1])
  const to = Number(numbers[2] ?? from)
  return from >= 1 && from <= to && to <= 65535
}
