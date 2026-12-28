import { describe, expect, it } from 'vitest'
import {
  BLANK_REMOTE_OPTIONS,
  parseGeneralSettings,
  parseStaticHostMappings,
  parseSyslogLocal,
  parseSyslogRemote,
  parseUsers,
  staticHostMappingPath,
  syslogLocalPath,
  syslogRemotePath,
  systemPath,
  userPath,
} from './systemParse'

describe('general settings', () => {
  it('returns blanks when system is absent', () => {
    expect(parseGeneralSettings(undefined)).toEqual({
      hostName: undefined,
      domainName: undefined,
      domainSearch: [],
      nameServers: [],
      timeZone: undefined,
    })
    expect(parseStaticHostMappings(undefined)).toEqual([])
    expect(parseUsers(undefined)).toEqual([])
    expect(parseSyslogLocal(undefined)).toEqual([])
    expect(parseSyslogRemote(undefined)).toEqual([])
  })

  it('parses host-name, domain-name, time-zone', () => {
    const system = { 'host-name': 'router1', 'domain-name': 'example.com', 'time-zone': 'UTC' }
    expect(parseGeneralSettings(system).hostName).toBe('router1')
    expect(parseGeneralSettings(system).domainName).toBe('example.com')
    expect(parseGeneralSettings(system).timeZone).toBe('UTC')
  })

  it('parses what happens to an unconfirmed commit', () => {
    const system = { 'config-management': { 'commit-confirm': { action: 'reload' }, 'commit-revisions': '20' } }
    expect(parseGeneralSettings(system)).toMatchObject({ undoAction: 'reload', commitRevisions: '20' })
  })

  it('parses multi-valued domain-search and name-server, normalizing a single value to a one-element array', () => {
    const multi = { 'domain-search': ['a.com', 'b.com'], 'name-server': ['1.1.1.1', '9.9.9.9'] }
    const single = { 'domain-search': 'a.com', 'name-server': '1.1.1.1' }
    expect(parseGeneralSettings(multi).domainSearch).toEqual(['a.com', 'b.com'])
    expect(parseGeneralSettings(multi).nameServers).toEqual(['1.1.1.1', '9.9.9.9'])
    expect(parseGeneralSettings(single).domainSearch).toEqual(['a.com'])
    expect(parseGeneralSettings(single).nameServers).toEqual(['1.1.1.1'])
  })
})

describe('static host mappings', () => {
  it('parses addresses and aliases for each host-name', () => {
    const system = {
      'static-host-mapping': {
        'host-name': {
          fileserver: { inet: ['10.0.0.5', '10.0.0.6'], alias: ['files', 'nas'] },
          printer: { inet: '10.0.0.7' },
        },
      },
    }
    expect(parseStaticHostMappings(system)).toEqual([
      { hostName: 'fileserver', addresses: ['10.0.0.5', '10.0.0.6'], aliases: ['files', 'nas'] },
      { hostName: 'printer', addresses: ['10.0.0.7'], aliases: [] },
    ])
  })

  it('sorts by host-name', () => {
    const system = { 'static-host-mapping': { 'host-name': { zeta: {}, alpha: {} } } }
    expect(parseStaticHostMappings(system).map((m) => m.hostName)).toEqual(['alpha', 'zeta'])
  })
})

describe('users', () => {
  it('parses full-name, disable, and hasPassword', () => {
    const system = {
      login: {
        user: {
          alice: {
            'full-name': 'Alice Example',
            disable: {},
            authentication: { 'encrypted-password': '$6$...' },
          },
        },
      },
    }
    expect(parseUsers(system)).toMatchObject([
      {
        username: 'alice',
        fullName: 'Alice Example',
        disabled: true,
        hasPassword: true,
        hasPlaintextPassword: false,
        publicKeys: [],
      },
    ])
  })

  it('never exposes the real password value', () => {
    const system = {
      login: { user: { alice: { authentication: { 'encrypted-password': '$6$realhashvalue' } } } },
    }
    expect(parseUsers(system)[0]).not.toHaveProperty('encryptedPassword')
    expect(parseUsers(system)[0]).not.toHaveProperty('password')
  })

  it('reports hasPassword false when no password is configured', () => {
    const system = { login: { user: { alice: {} } } }
    expect(parseUsers(system)[0].hasPassword).toBe(false)
  })

  it('parses public keys, never exposing the key value', () => {
    const system = {
      login: {
        user: {
          alice: {
            authentication: {
              'public-keys': {
                'alice@laptop': { key: 'AAAAB3...', type: 'ssh-ed25519', options: 'from=&quot;10.0.0.0/24&quot;' },
              },
            },
          },
        },
      },
    }
    expect(parseUsers(system)[0].publicKeys).toEqual([
      { identifier: 'alice@laptop', type: 'ssh-ed25519', options: 'from="10.0.0.0/24"', hasKey: true },
    ])
    expect(parseUsers(system)[0].publicKeys[0]).not.toHaveProperty('key')
  })

  it('parses one-time codes, certificates, the home directory and operator groups', () => {
    const system = {
      login: {
        user: {
          alice: {
            authentication: { otp: { key: '••••••••', 'window-size': '5' }, principal: 'alice' },
            'home-directory': '/home/a',
            operator: { group: ['a', 'b'] },
          },
        },
      },
    }
    expect(parseUsers(system)[0]).toMatchObject({
      hasOtpKey: true,
      otpWindow: '5',
      principals: ['alice'],
      homeDirectory: '/home/a',
      operatorGroups: ['a', 'b'],
    })
  })

  it('sorts users by username', () => {
    const system = { login: { user: { zeta: {}, alpha: {} } } }
    expect(parseUsers(system).map((u) => u.username)).toEqual(['alpha', 'zeta'])
  })
})

describe('syslog', () => {
  it('parses local facility rules', () => {
    const system = { syslog: { local: { facility: { all: { level: 'info' }, kern: {} } } } }
    expect(parseSyslogLocal(system)).toEqual([
      { facility: 'all', level: 'info' },
      { facility: 'kern', level: undefined },
    ])
  })

  it('parses remote hosts with their own facility rules, protocol, and port', () => {
    const system = {
      syslog: {
        remote: {
          '10.0.0.1': {
            facility: { all: { level: 'debug' } },
            protocol: 'tcp',
            port: '6514',
          },
        },
      },
    }
    expect(parseSyslogRemote(system)).toMatchObject([
      {
        address: '10.0.0.1',
        facilities: [{ facility: 'all', level: 'debug' }],
        protocol: 'tcp',
        port: '6514',
      },
    ])
  })

  it('parses the options of a remote host', () => {
    const host = { vrf: 'mgmt', format: { 'octet-counted': {} }, tls: { 'auth-mode': 'name', 'permitted-peer': 'a' } }
    expect(parseSyslogRemote({ syslog: { remote: { '10.0.0.1': host } } })[0].options).toEqual({
      ...BLANK_REMOTE_OPTIONS,
      vrf: 'mgmt',
      octetCounted: true,
      tls: true,
      authMode: 'name',
      permittedPeers: ['a'],
    })
  })

  it('sorts remote hosts by address', () => {
    const system = { syslog: { remote: { '10.0.0.2': {}, '10.0.0.1': {} } } }
    expect(parseSyslogRemote(system).map((r) => r.address)).toEqual(['10.0.0.1', '10.0.0.2'])
  })
})

describe('path builders', () => {
  it('builds a system path', () => {
    expect(systemPath('host-name')).toEqual(['system', 'host-name'])
  })

  it('builds a static-host-mapping path', () => {
    expect(staticHostMappingPath('fileserver', 'inet')).toEqual([
      'system',
      'static-host-mapping',
      'host-name',
      'fileserver',
      'inet',
    ])
  })

  it('builds a user path', () => {
    expect(userPath('alice', 'full-name')).toEqual(['system', 'login', 'user', 'alice', 'full-name'])
  })

  it('builds syslog local/remote paths', () => {
    expect(syslogLocalPath('facility', 'all', 'level')).toEqual([
      'system',
      'syslog',
      'local',
      'facility',
      'all',
      'level',
    ])
    expect(syslogRemotePath('10.0.0.1', 'port')).toEqual(['system', 'syslog', 'remote', '10.0.0.1', 'port'])
  })
})
