import { asString, child, childEntries } from './configTree'

/** A part of IPsec that sends its traffic through a VTI. */
export interface VtiUser {
  name: string
  to: string
  disabled: boolean
}

/** What uses each VTI, by its name. `vpn` is the configuration. */
export function vtiUsers(vpn: unknown, vti: string): VtiUser[] {
  const ipsec = child(vpn, 'ipsec')
  const usersIn = (node: unknown, key: string, bindOf: (entry: unknown) => unknown, to: (name: string) => string) =>
    childEntries(node, key)
      .filter(([, entry]) => asString(bindOf(entry)) === vti)
      .map(([name, entry]) => ({ name, to: to(name), disabled: child(entry, 'disable') !== undefined }))
  return [
    ...usersIn(
      child(ipsec, 'site-to-site'),
      'peer',
      (peer) => child(child(peer, 'vti'), 'bind'),
      (name) => `/vpn/ipsec-site-to-site/${encodeURIComponent(name)}`,
    ),
    ...usersIn(
      child(ipsec, 'remote-access'),
      'connection',
      (connection) => child(connection, 'bind'),
      () => '/vpn/ipsec-remote-access',
    ),
  ]
}
