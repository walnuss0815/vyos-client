import { expect, it } from 'vitest'
import { blackboxPath, blackboxToOps, newDnsProbe, newPing, parseBlackbox } from './serviceBlackboxForm'

it('reads and changes the checks of the Blackbox exporter', () => {
  const saved = parseBlackbox({
    port: '9116',
    modules: {
      icmp: { name: { ping: { 'ip-protocol-fallback': {}, timeout: '3' } } },
      dns: { name: { dns: { 'query-name': 'example.com' } } },
    },
  })
  expect(saved.pings).toEqual([{ name: 'ping', protocol: '', fallback: true, timeout: '3' }])
  const after = {
    ...saved,
    port: '',
    pings: [{ ...newPing(), name: 'ping6', protocol: 'ipv6' }],
    dns: [...saved.dns, { ...newDnsProbe(), name: 'mail', queryName: 'example.org', queryType: 'MX' }],
  }
  const icmp = blackboxPath('modules', 'icmp', 'name')
  const mail = blackboxPath('modules', 'dns', 'name', 'mail')
  expect(blackboxToOps(saved, after)).toEqual([
    { op: 'delete', path: blackboxPath('port') },
    { op: 'delete', path: [...icmp, 'ping'] },
    { op: 'set', path: [...icmp, 'ping6', 'preferred-ip-protocol'], value: 'ipv6' },
    { op: 'set', path: [...icmp, 'ping6', 'ip-protocol-fallback'] },
    { op: 'set', path: [...mail, 'ip-protocol-fallback'] },
    { op: 'set', path: [...mail, 'query-name'], value: 'example.org' },
    { op: 'set', path: [...mail, 'query-type'], value: 'MX' },
  ])
})
