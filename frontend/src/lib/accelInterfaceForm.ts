import { entryOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { numberError } from './fieldChecks'
import type { ConfigOp } from './vyosApi'

// Where a PPPoE or IPoE server listens, and the devices that IPoE knows. Their other
// options are those of the VPN servers, see vpnAccelPppForm.ts.

export type AccelServiceKind = 'pppoe' | 'ipoe'

const serverPath = (kind: AccelServiceKind, ...rest: string[]) => ['service', `${kind}-server`, ...rest]

export interface AccelInterface {
  name: string
  /** Numbers and ranges. With any, the server listens on these instead. */
  vlans: string[]
  /** Creates the interface of a VLAN when a client uses it. */
  createsVlans: boolean
  /** PPPoE: listens on the interface itself next to its VLANs. */
  combined: boolean
  /** The rest is only for IPoE. */
  mode: string
  sharing: string
  start: string
  /** The addresses for clients. The router takes the first one. */
  network: string
  /** Another DHCP server that has the addresses, and what it knows this router by. */
  dhcpServer: string
  relayAddress: string
  luaFunction: string
}

export const blankAccelInterface = (): AccelInterface => ({
  name: '',
  vlans: [],
  createsVlans: false,
  combined: false,
  mode: '',
  sharing: '',
  start: '',
  network: '',
  dhcpServer: '',
  relayAddress: '',
  luaFunction: '',
})

const INTERFACE_PATHS: FieldPaths<Omit<AccelInterface, 'name'>> = {
  vlans: ['vlan'],
  createsVlans: ['vlan-mon'],
  combined: ['combined'],
  mode: ['mode'],
  sharing: ['network'],
  start: ['start-session'],
  network: ['client-subnet'],
  dhcpServer: ['external-dhcp', 'dhcp-relay'],
  relayAddress: ['external-dhcp', 'giaddr'],
  luaFunction: ['lua-username'],
}

export const accelInterfacePath = (kind: AccelServiceKind, name: string) => serverPath(kind, 'interface', name)

export const parseAccelInterfaces = (service: unknown, kind: AccelServiceKind): AccelInterface[] =>
  childEntries(child(service, `${kind}-server`), 'interface').map(([name, node]) => ({
    ...readFields<Omit<AccelInterface, 'name'>>(node, blankAccelInterface(), INTERFACE_PATHS),
    name,
  }))

export function accelInterfacesToOps(
  kind: AccelServiceKind,
  before: AccelInterface | undefined,
  after: AccelInterface,
): ConfigOp[] {
  return entryOps({
    path: serverPath(kind, 'interface'),
    id: 'name',
    before: before ? [before] : [],
    after: [after],
    blank: blankAccelInterface(),
    fields: INTERFACE_PATHS,
    nodes: [['external-dhcp']],
  })
}

/** A VLAN or a range of them. */
export function vlanRangeError(input: string): string | undefined {
  const [from, to = from, ...rest] = input.split('-')
  const isVlan = (text: string) => /\d/.test(text) && !numberError(text, 1, 4094)
  if (rest.length > 0 || !isVlan(from) || !isVlan(to) || Number(from) > Number(to)) {
    return 'Enter a number from 1 to 4094 or a range like 100-199.'
  }
}

// --- devices ----------------------------------------------------------------------

/** A device that IPoE lets in because of its MAC address. */
export interface IpoeDevice {
  /** Interface and MAC address: only together, they are unique. */
  name: string
  interfaceName: string
  mac: string
  vlan: string
  address: string
  uploadLimit: string
  downloadLimit: string
}

export const blankIpoeDevice = (): IpoeDevice => ({
  name: '',
  interfaceName: '',
  mac: '',
  vlan: '',
  address: '',
  uploadLimit: '',
  downloadLimit: '',
})

type DeviceFields = Omit<IpoeDevice, 'name' | 'interfaceName'>

const DEVICES = {
  id: 'mac' as const,
  blank: { vlan: '', address: '', uploadLimit: '', downloadLimit: '' },
  fields: {
    vlan: ['vlan'],
    address: ['ip-address'],
    uploadLimit: ['rate-limit', 'upload'],
    downloadLimit: ['rate-limit', 'download'],
  },
}

export const ipoeDevicePath = (interfaceName: string, ...mac: string[]) =>
  serverPath('ipoe', 'authentication', 'interface', interfaceName, ...mac.flatMap((address) => ['mac', address]))

export const ipoeDeviceName = (interfaceName: string, mac: string) => `${interfaceName.trim()} ${mac.trim()}`

export function parseIpoeDevices(service: unknown): IpoeDevice[] {
  const authentication = child(child(service, 'ipoe-server'), 'authentication')
  return childEntries(authentication, 'interface').flatMap(([interfaceName, node]) =>
    readEntries<DeviceFields, 'mac'>(child(node, 'mac'), DEVICES).map((device) => ({
      ...device,
      interfaceName,
      name: ipoeDeviceName(interfaceName, device.mac),
    })),
  )
}

export function ipoeDeviceToOps(before: IpoeDevice | undefined, after: IpoeDevice): ConfigOp[] {
  return entryOps<DeviceFields, 'mac'>({
    ...DEVICES,
    path: [...ipoeDevicePath(after.interfaceName.trim()), 'mac'],
    before: before ? [before] : [],
    after: [after],
    nodes: [['rate-limit']],
  })
}

/** What to delete for a device. VyOS rejects an interface without any device, so it
 * goes with its last one. */
export function ipoeDeviceDeletionPath({ interfaceName, mac }: IpoeDevice, kept: IpoeDevice[]): string[] {
  const isLast = !kept.some((other) => other.interfaceName === interfaceName && other.mac !== mac)
  return isLast ? ipoeDevicePath(interfaceName) : ipoeDevicePath(interfaceName, mac)
}

/** The interfaces and VLANs with several devices, of which VyOS only knows one. */
export function crowdedInterfaces(devices: IpoeDevice[]): string[] {
  const places = devices.map(({ interfaceName, vlan }) => (vlan ? `${interfaceName}.${vlan}` : interfaceName))
  return [...new Set(places.filter((place, i) => places.indexOf(place) !== i))]
}
