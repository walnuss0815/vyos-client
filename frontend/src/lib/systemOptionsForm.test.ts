import { describe, expect, it } from 'vitest'
import {
  autoNumberError,
  cpuListError,
  hasSystemOptions,
  parseSystemOptions,
  proxyErrors,
  systemOptionsToOps,
  type SystemOptions,
} from './systemOptionsForm'

const NONE = parseSystemOptions(undefined)
const change = (system: unknown, values: Partial<SystemOptions>) => {
  const before = parseSystemOptions(system)
  return systemOptionsToOps(before, { ...before, ...values })
}
const at = (...path: string[]) => ['system', ...path]

it('reads and keeps everything', () => {
  const system = {
    option: { kdump: {}, performance: 'network-latency', kernel: { cpu: { 'isolate-cpus': '2-3' }, quiet: {} } },
    console: { device: { ttyS0: { speed: '9600', kernel: {} } } },
    sysctl: { parameter: { 'net.a': { value: '1' }, 'net.fastopen_key': { value: '••••••••' } } },
    proxy: { url: 'http://p', port: '1', username: 'u', password: '••••••••' },
  }
  const options = parseSystemOptions(system)
  expect(options).toMatchObject({
    kdump: true,
    performance: ['network-latency'],
    isolateCpus: '2-3',
    quiet: true,
    consoleDevices: [{ name: 'ttyS0', speed: '9600', kernel: true }],
    sysctl: [
      { name: 'net.a', value: '1' },
      { name: 'net.fastopen_key', value: undefined },
    ],
    proxyPassword: undefined,
    isSet: { proxyPassword: true },
  })
  expect(systemOptionsToOps(options, options)).toEqual([])
  expect(systemOptionsToOps(NONE, NONE)).toEqual([])
})

describe('systemOptionsToOps', () => {
  it('switches the watchdog and kdump on and off with their options', () => {
    expect(change({}, { watchdog: true, watchdogTimeout: '30', kdump: true })).toEqual([
      { op: 'set', path: at('watchdog') },
      { op: 'set', path: at('watchdog', 'timeout'), value: '30' },
      { op: 'set', path: at('option', 'kdump') },
    ])
    const system = { watchdog: { module: 'softdog', timeout: '30' }, option: { kdump: { memory: '256' } } }
    expect(change(system, { watchdog: false, watchdogTimeout: '40', kdump: false })).toEqual([
      { op: 'delete', path: at('watchdog') },
      { op: 'delete', path: at('option', 'kdump') },
    ])
    expect(change(system, { watchdogModule: '' })).toEqual([{ op: 'delete', path: at('watchdog', 'module') }])
  })

  it('removes the proxy as a whole, with or without a password', () => {
    const proxy = { url: 'http://p', port: '1' }
    const cleared = { proxyUrl: '', proxyPort: '', proxyUsername: '' }
    expect(change({ proxy }, cleared)).toEqual([{ op: 'delete', path: at('proxy') }])
    expect(change({ proxy: { ...proxy, username: 'u', password: 'x' } }, { ...cleared, proxyPassword: null })).toEqual([
      { op: 'delete', path: at('proxy') },
    ])
  })

  it('reserves memory pages, and removes their size with the number', () => {
    const size = at('option', 'kernel', 'memory', 'hugepage-size', '2M')
    expect(change({}, { pages2M: '64' })).toEqual([{ op: 'set', path: [...size, 'hugepage-count'], value: '64' }])
    const system = { option: { kernel: { memory: { 'hugepage-size': { '2M': { 'hugepage-count': '64' } } } } } }
    expect(change(system, { pages2M: '' })).toEqual([{ op: 'delete', path: size }])
  })

  it('changes consoles and kernel parameters', () => {
    const system = { console: { device: { ttyS0: {} } }, sysctl: { parameter: { 'net.a': { value: '1' } } } }
    expect(
      change(system, {
        consoleDevices: [{ name: 'ttyS1', speed: '9600', kernel: false }],
        sysctl: [{ name: 'net.a', value: '2' }],
      }),
    ).toEqual([
      { op: 'delete', path: at('console', 'device', 'ttyS0') },
      { op: 'set', path: at('console', 'device', 'ttyS1', 'speed'), value: '9600' },
      { op: 'set', path: at('sysctl', 'parameter', 'net.a', 'value'), value: '2' },
    ])
  })
})

it('tells whether options are used', () => {
  expect(hasSystemOptions({ 'host-name': 'a', logs: {} })).toBe(false)
  expect(hasSystemOptions({ console: { device: { ttyS0: {} } } })).toBe(true)
})

it('checks lists of CPUs', () => {
  expect(['', '0', '1,3-5', '3-3,511'].filter(cpuListError)).toEqual([])
  expect(['a', '1,', '5-3', '3,2', '1-3,3', '512'].filter((list) => !cpuListError(list))).toEqual([])
})

it('checks numbers that can be automatic, also very big ones', () => {
  const error = (value: string) => autoNumberError(value, 8n, 18446744073709551615n)
  expect(['', 'auto', '8', '18446744073709551615'].filter(error)).toEqual([])
  expect(['7', '18446744073709551616', 'x', '-9'].filter((value) => !error(value))).toEqual([])
})

it('checks the proxy like VyOS', () => {
  const errors = (values: Partial<SystemOptions>) =>
    Object.entries(proxyErrors({ ...NONE, ...values })).flatMap(([key, error]) => (error ? key : []))
  expect(errors({})).toEqual([])
  expect(errors({ proxyUrl: 'http://p.example.com' })).toEqual(['port'])
  expect(errors({ proxyPort: '1' })).toEqual(['url'])
  expect(errors({ proxyUrl: 'http://P/x', proxyPort: '1' })).toEqual(['url'])
  expect(errors({ proxyUrl: 'https://p', proxyPort: '1', proxyUsername: 'u' })).toEqual(['password'])
  expect(errors({ proxyUrl: 'https://p', proxyPort: '1', isSet: { proxyPassword: true } })).toEqual(['username'])
  expect(errors({ isSet: { proxyPassword: true }, proxyPassword: null })).toEqual([])
})
