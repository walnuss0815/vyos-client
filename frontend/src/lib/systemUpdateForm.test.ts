import { describe, expect, it } from 'vitest'
import {
  hasCredentials,
  parseUpdateCheck,
  ROLLING_URL,
  STREAM_URL,
  updateCheckToOps,
  updateSourceOf,
  updateUrlError,
} from './systemUpdateForm'

const URL = 'https://example.com/version.json'
const PATH = ['system', 'update-check']

describe('system update check', () => {
  it('reads the settings', () => {
    expect(parseUpdateCheck({ 'update-check': { url: URL, 'auto-check': {} } })).toEqual({ url: URL, autoCheck: true })
    expect(parseUpdateCheck(undefined)).toEqual({ url: '', autoCheck: false })
  })

  it('queues only what changed, and never leaves an empty node', () => {
    const off = { url: '', autoCheck: false }
    const on = { url: URL, autoCheck: true }
    expect(updateCheckToOps(off, on)).toEqual([
      { op: 'set', path: [...PATH, 'url'], value: URL },
      { op: 'set', path: [...PATH, 'auto-check'] },
    ])
    expect(updateCheckToOps(on, { ...on, autoCheck: false })).toEqual([{ op: 'delete', path: [...PATH, 'auto-check'] }])
    expect(updateCheckToOps(on, off)).toEqual([{ op: 'delete', path: PATH }])
  })

  it('checks the address', () => {
    const error = (url: string, autoCheck = false) => updateUrlError({ url, autoCheck })
    expect(error('')).toBeUndefined()
    expect(error(URL)).toBeUndefined()
    expect(error('', true)).toMatch(/Enter an address/)
    expect(error('example.com')).toMatch(/http/)
  })

  it('finds a password in an address', () => {
    expect(hasCredentials('https://user:secret@example.com/')).toBe(true)
    expect(hasCredentials('https://token@example.com')).toBe(true)
    expect(hasCredentials('https://example.com/a@b')).toBe(false)
  })
})

describe('update source', () => {
  it('knows the files that the app offers, under each address of VyOS', () => {
    const nightly = 'https://raw.githubusercontent.com/vyos/vyos-nightly-build'
    for (const branch of ['current', 'rolling', 'refs/heads/current', 'refs/heads/rolling']) {
      expect(updateSourceOf(`${nightly}/${branch}/version.json`)).toBe('rolling')
    }
    expect(updateSourceOf(ROLLING_URL)).toBe('rolling')
    expect(updateSourceOf(` ${STREAM_URL}`)).toBe('stream')
  })

  it('takes everything else for an own address', () => {
    for (const url of [
      '',
      'https://example.com/version.json',
      'http://raw.githubusercontent.com/vyos/vyos-nightly-build/current/version.json',
      'https://raw.githubusercontent.com/vyos/vyos-nightly-build/other/version.json',
      'https://raw.githubusercontent.com/vyos/vyos-nightly-build/current/version.json?x=1',
      'https://raw.githubusercontent.com/walnuss0815/vyos-client/main/vyos-stream/version.json#x',
    ]) {
      expect(updateSourceOf(url)).toBeUndefined()
    }
  })
})
