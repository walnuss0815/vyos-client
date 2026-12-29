import { describe, expect, it } from 'vitest'
import { containerFormToOps, containerToFormValues, type ContainerFormValues } from './containerForm'
import { parseContainers } from './containerParse'
import { blankContainerDefinition } from './containerTypes'

const path = (...rest: string[]) => ['container', 'name', 'web', ...rest]
const set = (keys: string[], value?: string) => ({ op: 'set', path: path(...keys), ...(value && { value }) })
const add = (keys: string[], value: string) => ({ ...set(keys, value), additive: true })
const del = (keys: string[], value?: string) => ({ op: 'delete', path: path(...keys), ...(value && { value }) })

const blank = containerToFormValues(blankContainerDefinition())
const [container] = parseContainers({
  name: {
    web: {
      image: 'nginx:1',
      memory: '256',
      capability: ['net-raw', 'chown'],
      network: { lan: { address: '172.20.0.5', mac: '02:00:00:00:00:01' } },
      port: { http: { source: '8080', destination: '80', 'listen-address': '192.0.2.1' } },
      volume: { data: { source: '/config/web', destination: '/data', mode: 'ro' } },
      environment: { TZ: { value: 'UTC' }, DB_PASSWORD: { value: '••••••••' } },
      'health-check': { command: 'true', timeout: '5' },
    },
  },
})
const before = containerToFormValues(container)
const change = (values: Partial<ContainerFormValues>) => containerFormToOps('web', before, { ...before, ...values })

describe('containerFormToOps', () => {
  it('adds a container with everything in one go', () => {
    const ops = containerFormToOps('web', blank, {
      ...blank,
      image: ' nginx:1 ',
      restart: 'always',
      uid: '1000',
      privileged: true,
      capabilities: ['net-raw'],
      nameServers: ['192.0.2.53'],
      healthCommand: 'curl localhost',
      network: 'lan',
      addresses: ['172.20.0.5'],
      mac: 'auto',
      ports: [{ id: 'http', source: '8080', destination: '80', protocol: 'udp', listenAddresses: ['192.0.2.1'] }],
      volumes: [{ id: 'data', source: '/config/web', destination: '/data', mode: 'ro', propagation: 'shared' }],
      tmpfs: [{ id: 'run', destination: '/run', size: '64', chown: true }],
      devices: [{ id: 'tun', source: '/dev/net/tun', destination: '/dev/net/tun' }],
      environment: [{ name: 'DB_PASSWORD', value: 'hunter2' }],
      labels: [{ name: 'team', value: 'net' }],
      sysctl: [{ name: 'net.core.somaxconn', value: '1024' }],
    })
    expect(ops).toEqual([
      set(['image'], 'nginx:1'),
      set(['restart'], 'always'),
      set(['uid'], '1000'),
      set(['privileged']),
      add(['capability'], 'net-raw'),
      add(['name-server'], '192.0.2.53'),
      set(['health-check', 'command'], 'curl localhost'),
      set(['network', 'lan']),
      add(['network', 'lan', 'address'], '172.20.0.5'),
      set(['network', 'lan', 'mac'], 'auto'),
      set(['port', 'http', 'source'], '8080'),
      set(['port', 'http', 'destination'], '80'),
      set(['port', 'http', 'protocol'], 'udp'),
      add(['port', 'http', 'listen-address'], '192.0.2.1'),
      set(['volume', 'data', 'source'], '/config/web'),
      set(['volume', 'data', 'destination'], '/data'),
      set(['volume', 'data', 'mode'], 'ro'),
      set(['volume', 'data', 'propagation'], 'shared'),
      set(['tmpfs', 'run', 'destination'], '/run'),
      set(['tmpfs', 'run', 'size'], '64'),
      set(['tmpfs', 'run', 'chown']),
      set(['device', 'tun', 'source'], '/dev/net/tun'),
      set(['device', 'tun', 'destination'], '/dev/net/tun'),
      set(['environment', 'DB_PASSWORD', 'value'], 'hunter2'),
      set(['label', 'team', 'value'], 'net'),
      set(['sysctl', 'parameter', 'net.core.somaxconn', 'value'], '1024'),
    ])
  })

  it('queues nothing for an unchanged container', () => {
    expect(change({})).toEqual([])
  })

  it('never has the mask of a secret as its value', () => {
    expect(before.environment).toEqual([
      { name: 'DB_PASSWORD', value: undefined },
      { name: 'TZ', value: 'UTC' },
    ])
  })

  it('queues only what changed', () => {
    expect(
      change({
        memory: '',
        capabilities: ['net-raw', 'sys-time'],
        ports: [{ ...before.ports[0], source: '8081', listenAddresses: [] }],
        volumes: [],
        environment: [{ name: 'DB_PASSWORD', value: 'new' }],
      }),
    ).toEqual([
      del(['memory']),
      add(['capability'], 'sys-time'),
      del(['capability'], 'chown'),
      set(['port', 'http', 'source'], '8081'),
      del(['port', 'http', 'listen-address'], '192.0.2.1'),
      del(['volume', 'data']),
      del(['environment', 'TZ']),
      set(['environment', 'DB_PASSWORD', 'value'], 'new'),
    ])
  })

  it('removes the health check with its last value', () => {
    expect(change({ healthCommand: '' })).toEqual([del(['health-check', 'command'])])
    expect(change({ healthCommand: '', healthTimeout: '' })).toEqual([del(['health-check'])])
  })

  it('moves to another network, with the address there', () => {
    expect(change({ network: 'dmz', addresses: ['172.21.0.5'], mac: '' })).toEqual([
      del(['network', 'lan']),
      set(['network', 'dmz']),
      add(['network', 'dmz', 'address'], '172.21.0.5'),
    ])
  })

  it("leaves its network when it shares the router's", () => {
    const shared = { ...before, allowHostNetworks: true }
    expect(containerFormToOps('web', before, shared)).toEqual([set(['allow-host-networks']), del(['network', 'lan'])])
    expect(containerFormToOps('web', { ...shared, network: '', addresses: [], mac: '' }, { ...before, mac: '' })).toEqual([
      del(['allow-host-networks']),
      set(['network', 'lan']),
      add(['network', 'lan', 'address'], '172.20.0.5'),
    ])
  })
})
