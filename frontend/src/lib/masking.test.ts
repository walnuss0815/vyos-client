import { describe, expect, it } from 'vitest'
import { carriesSecret, MASK_PLACEHOLDER, isMaskedPath, isSensitiveIdentifier, isSensitiveLeaf, isSensitivePath, maskValue } from './masking'

describe('isSensitiveLeaf', () => {
  it('matches known sensitive leaf names, case-insensitively', () => {
    expect(isSensitiveLeaf('password')).toBe(true)
    expect(isSensitiveLeaf('Password')).toBe(true)
    expect(isSensitiveLeaf('plaintext-password')).toBe(true)
    expect(isSensitiveLeaf('pre-shared-key')).toBe(true)
    expect(isSensitiveLeaf('community')).toBe(true)
    expect(isSensitiveLeaf('cak')).toBe(true)
    expect(isSensitiveLeaf('md5')).toBe(true)
    expect(isSensitiveLeaf('client-secret')).toBe(true)
    expect(isSensitiveLeaf('cisco-authentication')).toBe(true)
    expect(isSensitiveLeaf('maxmind-license-key')).toBe(true)
    expect(isSensitiveLeaf('shared-secret')).toBe(true)
    expect(isSensitiveLeaf('ipv6-peer-interface-id-secret')).toBe(true)
  })

  it('normalizes underscores to hyphens', () => {
    expect(isSensitiveLeaf('plaintext_password')).toBe(true)
  })

  it('does not match ordinary leaf names', () => {
    expect(isSensitiveLeaf('host-name')).toBe(false)
    expect(isSensitiveLeaf('address')).toBe(false)
    expect(isSensitiveLeaf('description')).toBe(false)
  })

  it('does not match leaves holding the name of a PKI entry', () => {
    expect(isSensitiveLeaf('shared-secret-key')).toBe(false)
    expect(isSensitiveLeaf('auth-key')).toBe(false)
    expect(isSensitiveLeaf('crypt-key')).toBe(false)
  })
})

it('masks leaves that are only secret below certain nodes', () => {
  const isMasked = (path: string) => isMaskedPath(path.split(' '))
  expect(isMasked('protocols nhrp tunnel tun0 authentication')).toBe(true)
  expect(isMasked('system config-management commit-archive location')).toBe(true)
  expect(isMasked('interfaces openvpn vtun0 authentication username')).toBe(true)
  expect(isMasked('interfaces pppoe pppoe0 authentication username')).toBe(false)
  expect(isMasked('protocols ospf area 0 authentication')).toBe(false)
  expect(isMasked('tunnel tun0 authentication')).toBe(false)
})

it('masks every secret of the servers and routing protocols', () => {
  for (const path of [
    'protocols ospf area 1 virtual-link 192.0.2.2 authentication plaintext-password',
    'protocols ospf area 1 virtual-link 192.0.2.2 authentication md5 key-id 1 md5-key',
    'vrf name red protocols ospf area 1 virtual-link 192.0.2.2 authentication md5 key-id 1 md5-key',
    'vpn l2tp remote-access authentication radius dynamic-author key',
    'vpn sstp authentication radius server 192.0.2.9 key',
    'vpn pptp remote-access ppp-options ipv6-peer-interface-id-secret',
    'vpn l2tp remote-access ipsec-settings authentication x509 passphrase',
    'service pppoe-server authentication local-users username alice password',
    'service pppoe-server authentication radius server 192.0.2.9 key',
    'service pppoe-server authentication radius dynamic-author key',
    'service pppoe-server ppp-options ipv6-peer-interface-id-secret',
    'service ipoe-server authentication radius server 192.0.2.9 key',
    'service ipoe-server authentication radius dynamic-author key',
    'service dhcp-server dynamic-dns-update tsig-key updates secret',
    'vrf name red service dhcp-server dynamic-dns-update tsig-key updates secret',
    'vpn ipsec profile offices authentication pre-shared-secret',
    'vpn ipsec authentication ppk offices secret',
    'protocols isis area-password md5',
    'protocols isis domain-password plaintext-password',
    'vrf name red protocols isis area-password plaintext-password',
    'vrf name red protocols isis domain-password md5',
    'vrf name red protocols isis interface eth1 password md5',
    'vrf name red protocols isis interface eth1 password plaintext-password',
    'protocols openfabric domain FAB domain-password md5',
    'protocols openfabric domain FAB interface eth1 password plaintext-password',
  ]) {
    expect(isMaskedPath(path.split(' ')), path).toBe(true)
  }
})

describe('isSensitivePath', () => {
  it('checks only the last path segment', () => {
    expect(isSensitivePath(['service', 'https', 'api', 'keys', 'id', 'ui', 'key'])).toBe(true)
    expect(isSensitivePath(['system', 'host-name'])).toBe(false)
  })

  it('returns false for an empty path', () => {
    expect(isSensitivePath([])).toBe(false)
  })
})

describe('isSensitiveIdentifier', () => {
  it('matches a substring of a compound tag-node identifier, case-insensitively', () => {
    expect(isSensitiveIdentifier('DB_PASSWORD')).toBe(true)
    expect(isSensitiveIdentifier('db-password')).toBe(true)
    expect(isSensitiveIdentifier('STRIPE_API_KEY')).toBe(true)
    expect(isSensitiveIdentifier('SESSION_SECRET')).toBe(true)
  })

  it('does not match ordinary identifiers', () => {
    expect(isSensitiveIdentifier('TZ')).toBe(false)
    expect(isSensitiveIdentifier('NODE_ENV')).toBe(false)
    expect(isSensitiveIdentifier('PORT')).toBe(false)
  })
})

describe('isMaskedPath', () => {
  it('still matches an exact sensitive leaf name', () => {
    expect(isMaskedPath(['system', 'login', 'user', 'x', 'authentication', 'plaintext-password'])).toBe(true)
    expect(isMaskedPath(['system', 'host-name'])).toBe(false)
  })

  it('matches only the key of an OpenVPN shared-secret entry, not its other leaves', () => {
    expect(isMaskedPath(['pki', 'openvpn', 'shared-secret', 'site-a', 'key'])).toBe(true)
    expect(isMaskedPath(['pki', 'openvpn', 'shared-secret', 'site-a', 'version'])).toBe(false)
  })

  it('matches a generic "value" leaf whose tag-node identifier looks sensitive', () => {
    expect(isMaskedPath(['container', 'name', 'web', 'environment', 'DB_PASSWORD', 'value'])).toBe(true)
  })

  it('does not match a generic "value" leaf whose identifier does not look sensitive', () => {
    expect(isMaskedPath(['container', 'name', 'web', 'environment', 'TZ', 'value'])).toBe(false)
  })

  it('does not mask the texts of DNS records, which are public', () => {
    const records = ['service', 'dns', 'forwarding', 'authoritative-domain', 'example.com', 'records']
    expect(isMaskedPath([...records, 'txt', 'default._domainkey', 'value'])).toBe(false)
    expect(isMaskedPath([...records, 'spf', 'auth', 'value'])).toBe(false)
    expect(isMaskedPath(['container', 'name', 'web', 'environment', 'default._domainkey', 'value'])).toBe(true)
  })

  it('masks the passwords of RIP, but not the name of the key for an RPKI cache', () => {
    const authentication = ['protocols', 'rip', 'interface', 'eth1', 'authentication']
    expect(isMaskedPath([...authentication, 'plaintext-password'])).toBe(true)
    expect(isMaskedPath([...authentication, 'md5', '1', 'password'])).toBe(true)
    expect(isMaskedPath(['vrf', 'name', 'red', 'protocols', 'rpki', 'cache', '192.0.2.4', 'ssh', 'key'])).toBe(false)
    expect(isMaskedPath(['pki', 'openssh', 'cachekey', 'private', 'key'])).toBe(true)
  })

  it('masks the passwords of LDP neighbors', () => {
    expect(isMaskedPath(['protocols', 'mpls', 'ldp', 'neighbor', '10.255.0.2', 'password'])).toBe(true)
    expect(isMaskedPath(['protocols', 'mpls', 'ldp', 'neighbor', '10.255.0.2', 'ttl-security'])).toBe(false)
  })

  it('only checks the immediate second-to-last segment, not any ancestor further up', () => {
    expect(isMaskedPath(['container', 'name', 'my-secret-app', 'environment', 'TZ', 'value'])).toBe(false)
  })
})

describe('maskValue', () => {
  it('masks sensitive values', () => {
    expect(maskValue(['system', 'login', 'user', 'x', 'authentication', 'plaintext-password'], 'hunter2')).toBe(
      MASK_PLACEHOLDER,
    )
  })

  it('leaves non-sensitive values unchanged', () => {
    expect(maskValue(['system', 'host-name'], 'router1')).toBe('router1')
  })

  it('masks a sensitive-looking environment variable value', () => {
    expect(maskValue(['container', 'name', 'web', 'environment', 'DB_PASSWORD', 'value'], 'hunter2')).toBe(
      MASK_PLACEHOLDER,
    )
  })

  it.each([
    ['scp://bob:hunt@er/2@192.0.2.1:22/dir', 'scp://••••••••@192.0.2.1:22/dir'],
    ['git+https://token@example.com/a.git', 'git+https://••••••••@example.com/a.git'],
    ['tftp://192.0.2.1/dir', 'tftp://192.0.2.1/dir'],
    ['bob:hunter2@192.0.2.1', MASK_PLACEHOLDER],
  ])('masks only the user name and password of %s', (url, masked) => {
    expect(maskValue(['system', 'config-management', 'commit-archive', 'location'], url)).toBe(masked)
  })

  it('masks the login in the address of a remote firewall group', () => {
    const path = ['firewall', 'group', 'remote-group', 'LIST', 'url']
    expect(maskValue(path, 'https://bob:hunter2@example.com/a')).toBe('https://••••••••@example.com/a')
    expect(carriesSecret({ path, value: 'https://bob:hunter2@example.com/a' })).toBe(true)
    expect(carriesSecret({ path, value: 'https://example.com/a' })).toBe(false)
    expect(carriesSecret({ path: ['firewall', 'global-options', 'geoip', 'maxmind-license-key'], value: 'x' })).toBe(true)
  })

  it.each([
    'system update-check url',
    'system proxy url',
    'service dns dynamic name home address web url',
    'service dns forwarding zone-cache example.org source url',
  ])('masks the login in %s', (text) => {
    const path = text.split(' ')
    expect(maskValue(path, 'https://bob:hunter2@example.com/a')).toBe('https://••••••••@example.com/a')
    expect(maskValue(path, 'https://example.com/a')).toBe('https://example.com/a')
  })

  it('masks the login in the addresses of Telegraf, and the key of the second router', () => {
    const telegraf = ['service', 'monitoring', 'telegraf']
    for (const path of [
      [...telegraf, 'loki', 'url'],
      [...telegraf, 'prometheus', 'input', 'switch', 'url'],
    ]) {
      expect(maskValue(path, 'http://bob:hunter2@192.0.2.1/a')).toBe('http://••••••••@192.0.2.1/a')
      expect(maskValue(path, 'http://192.0.2.1/a')).toBe('http://192.0.2.1/a')
    }
    expect(maskValue(['service', 'config-sync', 'secondary', 'key'], 'hunter2')).toBe(MASK_PLACEHOLDER)
  })

  it.each([
    ['webproxy authentication ldap password', true],
    ['webproxy authentication ldap bind-dn', false],
    ['stunnel client mail options username', true],
    ['stunnel client mail options password', true],
    ['stunnel server web psk office secret', true],
    ['stunnel server web psk office id', false],
  ])('knows whether %s is a secret', (path, isSecret) => {
    expect(maskValue(['service', ...path.split(' ')], 'hunter2')).toBe(isSecret ? MASK_PLACEHOLDER : 'hunter2')
  })

  it('masks only the login in the options of another proxy', () => {
    const path = ['service', 'webproxy', 'cache-peer', 'hq', 'options']
    const value = 'no-query login=bob:hunter2 default'
    expect(maskValue(path, value)).toBe('no-query login=•••••••• default')
    expect(carriesSecret({ path, value })).toBe(true)
    expect(maskValue(path, 'no-query login=PASS')).toBe('no-query login=PASS')
    expect(carriesSecret({ path, value: 'no-query login=PASS' })).toBe(false)
  })

  it('leaves a non-sensitive-looking environment variable value unchanged', () => {
    expect(maskValue(['container', 'name', 'web', 'environment', 'TZ', 'value'], 'UTC')).toBe('UTC')
  })
})
