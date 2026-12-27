import { describe, expect, it } from 'vitest'
import {
  BLANK_QOS_MATCH,
  BLANK_QOS_MATCH_GROUP,
  describeQosMatch,
  parseQosMatches,
  parseQosMatchGroups,
  qosMatchGroupToOps,
  qosMatchOps,
  type QosMatch,
} from './qosMatchForm'

const CLASS = {
  match: {
    lan: { description: 'LAN', ip: { source: { address: '192.0.2.0/24', port: '80' }, protocol: 'tcp', tcp: { syn: {} } } },
    mac: { ether: { source: '02:00:00:00:00:01', protocol: 'arp' } },
    v6: { ipv6: { destination: { address: '2001:db8::/32' }, dscp: 'EF', 'max-length': '100', tcp: { ack: {} } }, mark: '5' },
    vlan: { interface: 'eth0', vif: '10' },
    empty: {},
  },
}
const matches = parseQosMatches(CLASS)
const byName = (name: string) => matches.find((match) => match.name === name) as QosMatch
const path = (...rest: string[]) => ['class', 'match', ...rest]

describe('matches', () => {
  it('shows every condition', () => {
    expect(Object.fromEntries(matches.map((match) => [match.name, describeQosMatch(match)]))).toEqual({
      lan: 'tcp from 192.0.2.0/24:80, SYN',
      mac: 'Ethernet arp from 02:00:00:00:00:01',
      v6: 'IPv6 to 2001:db8::/32, DSCP EF, up to 100 bytes, ACK, mark 5',
      vlan: 'in eth0, VLAN 10',
      empty: 'no conditions',
    })
  })

  it('queues nothing for unchanged matches', () => expect(qosMatchOps(['class'], matches, matches)).toEqual([]))

  it('adds a match', () => {
    const match = { ...BLANK_QOS_MATCH, name: 'a', ip: { ...BLANK_QOS_MATCH.ip, protocol: 'udp', destinationPort: '53' } }
    expect(qosMatchOps(['class'], [], [match])).toEqual([
      { op: 'set', path: path('a') },
      { op: 'set', path: path('a', 'ip', 'destination', 'port'), value: '53' },
      { op: 'set', path: path('a', 'ip', 'protocol'), value: 'udp' },
    ])
  })

  it('leaves nothing of IPv4 behind when a match changes to IPv6', () => {
    const lan = byName('lan')
    const changed = { ...lan, ip: BLANK_QOS_MATCH.ip, ipv6: { ...BLANK_QOS_MATCH.ipv6, protocol: 'tcp' } }
    expect(qosMatchOps(['class'], [lan], [changed])).toEqual([
      { op: 'delete', path: path('lan', 'ip') },
      { op: 'set', path: path('lan', 'ipv6', 'protocol'), value: 'tcp' },
    ])
  })

  it('removes the Ethernet conditions as a whole', () => {
    const mac = byName('mac')
    expect(qosMatchOps(['class'], [mac], [{ ...mac, etherSource: '', etherProtocol: '' }])).toEqual([
      { op: 'delete', path: path('mac', 'ether') },
    ])
  })
})

it('reads and changes match groups with references', () => {
  const [group] = parseQosMatchGroups({ 'traffic-match-group': { A: { 'match-group': 'B', match: { x: { mark: '1' } } } } })
  expect(group).toMatchObject({ name: 'A', groups: ['B'], matches: [{ name: 'x', mark: '1' }] })
  const base = ['qos', 'traffic-match-group', 'A']
  expect(qosMatchGroupToOps(group, { ...group, description: 'Test', groups: [], matches: [] })).toEqual([
    { op: 'set', path: [...base, 'description'], value: 'Test' },
    { op: 'delete', path: [...base, 'match-group'], value: 'B' },
    { op: 'delete', path: [...base, 'match', 'x'] },
  ])
  expect(qosMatchGroupToOps(undefined, { ...BLANK_QOS_MATCH_GROUP, name: 'A' })).toEqual([{ op: 'set', path: base }])
})
