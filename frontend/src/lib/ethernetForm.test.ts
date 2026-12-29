import { describe, expect, it } from 'vitest'
import { ethernetFormat, fixedSpeed, ringError, speedLabel, speedOptions, withFixedSpeed } from './ethernetForm'

const ETH1 = ['interfaces', 'ethernet', 'eth1']

describe('ethernetFormat', () => {
  const eth1 = ethernetFormat.parse({
    speed: '1000',
    duplex: 'full',
    'disable-flow-control': {},
    offload: { gro: {}, 'hw-tc-offload': {} },
    'ring-buffer': { rx: '512' },
    'interrupt-coalescing': { 'adaptive-rx': {}, 'rx-usecs': '8' },
    mtu: '1400',
  })

  it('reads the options', () => {
    expect(eth1).toMatchObject({ speed: '1000', duplex: 'full', noFlowControl: true, ringRx: '512', ringTx: '', mtu: '1400' })
    expect(eth1.offloads).toMatchObject({ gro: true, gso: false, 'hw-tc-offload': true })
    expect(eth1.interrupts).toMatchObject({ 'adaptive-rx': true, 'adaptive-tx': false, 'rx-usecs': '8', 'tx-usecs': '' })
    expect(ethernetFormat.parse({})).toEqual(ethernetFormat.blank)
  })

  it('queues only what changed', () => {
    expect(ethernetFormat.toOps(ETH1, eth1, { ...eth1 })).toEqual([])
    expect(
      ethernetFormat.toOps(ETH1, eth1, {
        ...eth1,
        ...withFixedSpeed('100/half'),
        offloads: { ...eth1.offloads, gro: false, tso: true },
        interrupts: { ...eth1.interrupts, 'rx-usecs': '16' },
      }),
    ).toEqual([
      { op: 'set', path: [...ETH1, 'speed'], value: '100' },
      { op: 'set', path: [...ETH1, 'duplex'], value: 'half' },
      { op: 'delete', path: [...ETH1, 'offload', 'gro'] },
      { op: 'set', path: [...ETH1, 'offload', 'tso'] },
      { op: 'set', path: [...ETH1, 'interrupt-coalescing', 'rx-usecs'], value: '16' },
    ])
  })

  it('leaves no empty nodes, which VyOS would check the card for', () => {
    const { offloads, ringRx, interrupts } = ethernetFormat.blank
    expect(ethernetFormat.toOps(ETH1, eth1, { ...eth1, offloads, ringRx, interrupts })).toEqual(
      ['ring-buffer', 'offload', 'interrupt-coalescing'].map((node) => ({ op: 'delete', path: [...ETH1, node] })),
    )
  })
})

describe('speed', () => {
  it('is one choice', () => {
    expect(fixedSpeed({ speed: '', duplex: '' })).toBe('')
    expect(fixedSpeed({ speed: 'auto', duplex: 'auto' })).toBe('')
    expect(fixedSpeed({ speed: '100', duplex: 'half' })).toBe('100/half')
    expect(withFixedSpeed('')).toEqual({ speed: '', duplex: '' })
    expect(speedLabel('2500/full')).toBe('2.5 Gbit/s')
    expect(speedLabel('100/half')).toBe('100 Mbit/s, half duplex')
  })

  it('offers what both the card and VyOS know', () => {
    expect(speedOptions(['1000/half', '1000/full', '200000/full'])).toEqual(['1000/half', '1000/full'])
    expect(speedOptions([])).toEqual([])
    expect(speedOptions()).toContain('100000/full')
  })
})

it('checks the size of ring buffers', () => {
  expect(ringError('4096')).toBeUndefined()
  expect(ringError('4096', 256)).toMatch(/from 80 to 256/)
  expect(ringError('', 0)).toBeUndefined()
  expect(ringError('128', 0)).toMatch(/no ring buffers/)
})
