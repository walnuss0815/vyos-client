import { describe, expect, it } from 'vitest'
import {
  accelInterfacesToOps,
  blankAccelInterface,
  blankIpoeDevice,
  crowdedInterfaces,
  ipoeDeviceDeletionPath,
  ipoeDeviceToOps,
  parseAccelInterfaces,
  parseIpoeDevices,
  vlanRangeError,
} from './accelInterfaceForm'

const MAC = '02:00:00:00:00:01'
const OTHER = '02:00:00:00:00:02'
const IPOE = ['service', 'ipoe-server']
const SERVICE = {
  'ipoe-server': {
    interface: {
      eth1: { 'client-subnet': '100.64.0.0/24', 'external-dhcp': { 'dhcp-relay': '192.0.2.4', giaddr: '100.64.0.1' } },
      eth2: { vlan: ['100-199', '300'], 'vlan-mon': {}, network: 'vlan' },
    },
    authentication: {
      interface: { eth2: { mac: { [MAC]: { vlan: '100', 'rate-limit': { upload: '1', download: '2' } }, [OTHER]: {} } } },
    },
  },
}

describe('interfaces', () => {
  const [eth1, eth2] = parseAccelInterfaces(SERVICE, 'ipoe')

  it('reads and changes them', () => {
    expect(eth2).toMatchObject({ name: 'eth2', vlans: ['100-199', '300'], createsVlans: true, sharing: 'vlan' })
    expect(accelInterfacesToOps('ipoe', eth1, { ...eth1, dhcpServer: '', relayAddress: '', mode: 'l3' })).toEqual([
      { op: 'set', path: [...IPOE, 'interface', 'eth1', 'mode'], value: 'l3' },
      { op: 'delete', path: [...IPOE, 'interface', 'eth1', 'external-dhcp'] },
    ])
  })

  it('adds one without any options', () => {
    expect(accelInterfacesToOps('pppoe', undefined, { ...blankAccelInterface(), name: 'eth1' })).toEqual([
      { op: 'set', path: ['service', 'pppoe-server', 'interface', 'eth1'] },
    ])
  })

  it('checks VLANs', () => {
    for (const valid of ['1', '4094', '100-199']) expect(vlanRangeError(valid)).toBeUndefined()
    for (const invalid of ['0', '4095', '200-100', '1-2-3', '1-', 'a']) expect(vlanRangeError(invalid)).toBeDefined()
  })
})

describe('devices', () => {
  const devices = parseIpoeDevices(SERVICE)
  const mac = [...IPOE, 'authentication', 'interface', 'eth2', 'mac']

  it('reads and changes them', () => {
    expect(devices).toEqual([
      { ...blankIpoeDevice(), name: `eth2 ${MAC}`, interfaceName: 'eth2', mac: MAC, vlan: '100', uploadLimit: '1', downloadLimit: '2' },
      { ...blankIpoeDevice(), name: `eth2 ${OTHER}`, interfaceName: 'eth2', mac: OTHER },
    ])
    expect(ipoeDeviceToOps(devices[0], { ...devices[0], uploadLimit: '', downloadLimit: '', address: '100.64.0.9' })).toEqual([
      { op: 'set', path: [...mac, MAC, 'ip-address'], value: '100.64.0.9' },
      { op: 'delete', path: [...mac, MAC, 'rate-limit'] },
    ])
  })

  it('deletes the interface with its last device', () => {
    expect(ipoeDeviceDeletionPath(devices[0], devices)).toEqual([...mac, MAC])
    expect(ipoeDeviceDeletionPath(devices[0], [devices[0]])).toEqual(mac.slice(0, -1))
  })

  it('finds places with more devices than VyOS can tell apart', () => {
    expect(crowdedInterfaces(devices)).toEqual([])
    expect(crowdedInterfaces([...devices, { ...devices[1], mac: MAC }])).toEqual(['eth2'])
    expect(crowdedInterfaces([devices[0], { ...devices[1], vlan: '100' }])).toEqual(['eth2.100'])
  })
})
