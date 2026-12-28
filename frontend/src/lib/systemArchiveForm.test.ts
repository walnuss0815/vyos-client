import { describe, expect, it } from 'vitest'
import {
  archivePath,
  blankLocation,
  hasNamedLocations,
  locationAddress,
  locationToOps,
  locationUrl,
  locationUrlsToOps,
  parseArchiveSettings,
  parseLocations,
  parseLocationUrls,
} from './systemArchiveForm'

const system = (location: unknown) => ({ 'config-management': { 'commit-archive': { location } } })
const NAS = {
  scp: { server: '192.0.2.1', path: '/a', authentication: { username: 'bob', password: '••••••••' } },
}
const [nas] = parseLocations(system({ nas: NAS }))
const at = (...rest: string[]) => archivePath('location', 'nas', ...rest)

describe('hasNamedLocations', () => {
  it('goes by what the router has, and else by its version', () => {
    expect(hasNamedLocations(system({ nas: NAS }), '2025.11')).toBe(true)
    expect(hasNamedLocations(system('scp://a/b'), '2026.12.24-0014-rolling')).toBe(false)
    expect(hasNamedLocations(system(['scp://a/b', 'scp://a/c']), '2026.11')).toBe(false)
    const versions = ['2025.11', '2026.03', '1.5.0', '2026.11', '2026.12.24-0014-rolling', '2027.02']
    expect(versions.map((version) => hasNamedLocations({}, version))).toEqual([false, false, false, true, true, true])
  })
})

describe('locations with a name', () => {
  it('are read without the password', () => {
    expect(nas).toMatchObject({ name: 'nas', protocol: 'scp', username: 'bob', password: undefined, isSet: { password: true } })
    expect(locationAddress(nas)).toBe('scp://192.0.2.1/a')
  })

  it('are added', () => {
    const git = { ...blankLocation(), name: 'g', protocol: 'git', transport: 'file', path: '/r', server: 'left over', username: 'x' }
    expect(locationToOps(undefined, git)).toEqual([
      { op: 'set', path: archivePath('location', 'g', 'git', 'transport'), value: 'file' },
      { op: 'set', path: archivePath('location', 'g', 'git', 'path'), value: '/r' },
    ])
  })

  it('keep the password unless it is changed', () => {
    expect(locationToOps(nas, nas)).toEqual([])
    expect(locationToOps(nas, { ...nas, port: '2222' })).toEqual([{ op: 'set', path: at('scp', 'port'), value: '2222' }])
  })

  // VyOS rejects an empty authentication.
  it('lose the login as a whole', () => {
    expect(locationToOps(nas, { ...nas, username: '', password: null })).toEqual([
      { op: 'delete', path: at('scp', 'authentication') },
    ])
    const noPassword = { ...nas, isSet: { password: false } }
    expect(locationToOps(noPassword, { ...noPassword, username: '' })).toEqual([
      { op: 'delete', path: at('scp', 'authentication') },
    ])
  })

  it('are set again with another protocol, because VyOS allows only one', () => {
    expect(locationToOps(nas, { ...nas, protocol: 'sftp', password: 'new' })).toEqual([
      { op: 'delete', path: at('scp') },
      { op: 'set', path: at('sftp', 'server'), value: '192.0.2.1' },
      { op: 'set', path: at('sftp', 'path'), value: '/a' },
      { op: 'set', path: at('sftp', 'authentication', 'username'), value: 'bob' },
      { op: 'set', path: at('sftp', 'authentication', 'password'), value: 'new' },
    ])
  })
})

describe('locations of older versions', () => {
  const entry = { ...blankLocation(), protocol: 'scp', server: 'nas.example.com', path: 'a dir/b' }

  it.each([
    [entry, 'scp://nas.example.com/a%20dir/b'],
    [{ ...entry, username: 'bob', password: "p@ss/w:o'rd!" }, 'scp://bob:p%40ss%2Fw%3Ao%27rd%21@nas.example.com/a%20dir/b'],
    [{ ...entry, server: '2001:db8::1', port: '22', path: '' }, 'scp://[2001:db8::1]:22'],
    [{ ...entry, protocol: 'tftp', username: 'left over' }, 'tftp://nas.example.com/a%20dir/b'],
    [{ ...entry, protocol: 'git', username: 'token' }, 'git+https://token@nas.example.com/a%20dir/b'],
    [{ ...entry, protocol: 'git', transport: 'file', path: '/repo' }, 'git+file:///repo'],
  ])('are written as an address', (location, url) => {
    expect(locationUrl(location)).toBe(url)
  })

  it('are added and removed, those that are only queued with their real value', () => {
    const before = ['scp://••••••••@a/x', 'scp://••••••••@b/x', 'tftp://c']
    const queued = new Map([['scp://••••••••@b/x', 'scp://bob:pw@b/x']])
    expect(locationUrlsToOps(before, { kept: ['tftp://c'], added: [entry] }, queued)).toEqual([
      { op: 'delete', path: archivePath('location'), value: 'scp://••••••••@a/x' },
      { op: 'delete', path: archivePath('location'), value: 'scp://bob:pw@b/x' },
      { op: 'set', path: archivePath('location'), value: 'scp://nas.example.com/a%20dir/b', additive: true },
    ])
  })

  it('are read from one or several values', () => {
    expect(parseLocationUrls(system('tftp://c'))).toEqual(['tftp://c'])
    expect(parseLocationUrls(system(['a', 'b']))).toEqual(['a', 'b'])
    expect(parseLocationUrls(system({ nas: NAS }))).toEqual([])
    expect(parseLocations(system('tftp://c'))).toEqual([])
  })
})

it('knows when VyOS needs revisions', () => {
  const settings = { 'config-management': { 'commit-revisions': '50', 'commit-confirm': { action: 'reload' } } }
  expect(parseArchiveSettings(settings)).toMatchObject({ revisions: '50', needsRevisions: true })
  expect(parseArchiveSettings({})).toMatchObject({ revisions: '', needsRevisions: false })
})
