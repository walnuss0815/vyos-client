import { ipv4ToInt } from './ipv4'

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

/** A port, a range of ports or the name of a service. */
export function portError(input: string): string | undefined {
  const value = input.trim()
  if (value === '' || isPort(value)) return
  return 'Enter a port from 1 to 65535, a range like 80-90 or a name like http.'
}

/** Ports as firewall and NAT rules match them: also several of them, and
 * with "!" in front everything but those. */
export function portListError(input: string): string | undefined {
  const value = input.trim()
  if (value === '' || value.replace(/^!/, '').split(',').every(isPort)) return
  return 'Enter ports from 1 to 65535, ranges or names, like 80,443,8000-8010 without spaces.'
}

export function descriptionError(input: string): string | undefined {
  // VyOS counts bytes, so an umlaut counts twice.
  if (new TextEncoder().encode(input.trim()).length > 255) return 'Too long, at most 255 characters.'
  if (input.includes("'")) return "Can't contain a single quote (')."
}

function isAddress(text: string): boolean {
  return !/\s/.test(text) && ipv4ToInt(text) !== undefined
}

function isRange(text: string): boolean {
  const ends = text.split('-')
  return ends.length === 2 && ends.every(isAddress) && ipv4ToInt(ends[0])! <= ipv4ToInt(ends[1])!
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
