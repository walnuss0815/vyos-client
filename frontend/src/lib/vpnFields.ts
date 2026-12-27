import { ipAddressError, ipv4Error, prefixError } from './fieldChecks'

/** What the fields of a VPN form get, in a drawer or a SettingsForm. */
export interface VpnFormProps<V> {
  values: V
  update: <K extends keyof V>(key: K, value: V[K]) => void
  submitted: boolean
}

/** The value of one field and how to change it. */
export function fieldOf<V>({ values, update }: Pick<VpnFormProps<V>, 'values' | 'update'>) {
  return <K extends keyof V>(key: K) => ({ value: values[key], onChange: (value: V[K]) => update(key, value) })
}

/** The entries that will exist after the commit. */
export function keptEntries<T extends { queued?: string }>(entries: T[]): T[] {
  return entries.filter((entry) => entry.queued !== 'deleted')
}

/** An IPv4 or IPv6 network. */
export const anyPrefixError = (value: string) => prefixError(value, value.includes(':'))

export function localAddressError(value: string): string | undefined {
  return value.trim() === 'any' ? undefined : ipAddressError(value)
}

export function peerAddressError(value: string): string | undefined {
  if (/[\s/]/.test(value)) return 'Enter an address without a prefix length, a host name or any.'
}

/** What is wrong with the name of something that has to exist. */
export function missingError(value: string, names: string[], noun: string): string | undefined {
  return value && !names.includes(value) ? `There is no ${noun} ${value}.` : undefined
}

export function poolNameError(name: string): string | undefined {
  if (!/^[-_a-zA-Z0-9][-\w.+]*$/.test(name)) return 'Use only letters, digits, dots, -, _ and +.'
}

/** A network, a single address, or a range within a /24 network. */
export function clientRangeError(input: string): string | undefined {
  const network = (address: string) => address.trim().split('.').slice(0, 3).join('.')
  const [start, stop] = input.split('-')
  const error = ipv4Error(input, { range: true })
  if (!error && stop !== undefined && network(start) !== network(stop)) {
    return 'Both ends have to be in the same /24 network.'
  }
  return error
}

export function otpKeyError(input: string | null | undefined): string | undefined {
  const key = input?.trim()
  if (key && !/^[a-fA-F0-9]{20,10000}$/.test(key)) return 'Enter at least 20 characters from 0 to 9 and a to f.'
}

export function hostNameError(input: string): string | undefined {
  const name = input.trim()
  if (name && !/^[A-Za-z0-9][-.A-Za-z0-9]*[A-Za-z0-9]$/.test(name)) return 'Enter a name like vpn.example.com.'
}
