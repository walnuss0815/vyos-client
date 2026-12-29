import { expect, it } from 'vitest'
import type { ConfigOp } from '../lib/vyosApi'
import { isCommitActive } from './appUpdate'

const CONFIG = {
  system: { 'host-name': 'r1', 'name-server': ['1.1.1.1', '9.9.9.9'] },
  service: { ssh: {} },
  pki: { certificate: { app: { certificate: 'x', private: { key: '••••' } } } },
}

const set = (path: string, value?: string): ConfigOp => ({ op: 'set', path: path.split(' '), value })
const remove = (path: string, value?: string): ConfigOp => ({ op: 'delete', path: path.split(' '), value })

it.each<[string, ConfigOp[], boolean]>([
  ['values, flags and nodes', [set('system host-name', 'r1'), set('service ssh'), set('pki certificate app')], true],
  ['one of several values', [set('system name-server', '9.9.9.9'), remove('system name-server', '8.8.8.8')], true],
  ['another value', [set('system host-name', 'r2')], false],
  ['a node that is still there', [remove('service ssh')], false],
  ['a deletion before a new value', [remove('system host-name'), set('system host-name', 'r1')], true],
  ['a deleted secret whose new value is not stored', [remove('pki certificate app private key')], true],
  ['a secret if everything else is active', [set('pki certificate app private key', 'k'), set('service ssh')], true],
  ['a secret if something else is missing', [set('pki certificate app private key', 'k'), set('service ntp')], false],
])('compares %s', (_, ops, active) => {
  const changes = ops.map((op, i) => ({ id: String(i), op, label: '' }))
  expect(isCommitActive(changes, CONFIG)).toBe(active)
})
