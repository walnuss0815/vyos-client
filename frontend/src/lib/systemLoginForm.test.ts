import { describe, expect, it } from 'vitest'
import {
  loginOptionsToOps,
  loginPath,
  missingOperatorGroups,
  operatorGroupToOps,
  parseLoginOptions,
  parseOperatorGroups,
} from './systemLoginForm'

const NONE = { timeout: '', maxSessions: '', beforeLogin: '', afterLogin: '' }

describe('banners', () => {
  const saved = parseLoginOptions({ login: { banner: { 'pre-login': '  /\\\\ \\n\\tKeep out\\n' } } })

  it('are shown with real line breaks', () => {
    expect(saved.beforeLogin).toBe('  /\\\\ \n\tKeep out\n')
    expect(loginOptionsToOps(saved, saved)).toEqual([])
  })

  it('are stored in one line', () => {
    const path = loginPath('banner', 'post-login')
    expect(loginOptionsToOps(NONE, { ...NONE, afterLogin: 'a\r\nb\tc\n' })).toEqual([
      { op: 'set', path, value: 'a\\nb\\tc' },
    ])
    expect(loginOptionsToOps({ ...NONE, afterLogin: 'a' }, { ...NONE, afterLogin: ' \n' })).toEqual([
      { op: 'delete', path },
    ])
  })
})

it('changes the limits', () => {
  expect(loginOptionsToOps({ ...NONE, timeout: '60' }, { ...NONE, maxSessions: '5' })).toEqual([
    { op: 'delete', path: loginPath('timeout') },
    { op: 'set', path: loginPath('max-login-session'), value: '5' },
  ])
})

it('reads and changes operator groups', () => {
  const [group] = parseOperatorGroups({
    login: { 'operator-group': { helpdesk: { 'command-policy': { allow: ['show interfaces', '* vpn'] } } } },
  })
  expect(group).toEqual({ name: 'helpdesk', commands: ['show interfaces', '* vpn'] })
  expect(operatorGroupToOps(group, { ...group, commands: ['* vpn', 'show log'] })).toEqual([
    { op: 'set', path: loginPath('operator-group', 'helpdesk', 'command-policy', 'allow'), value: 'show log', additive: true },
    { op: 'delete', path: loginPath('operator-group', 'helpdesk', 'command-policy', 'allow'), value: 'show interfaces' },
  ])
})

it('finds users of a group that does not exist', () => {
  const users = [
    { username: 'a', operatorGroups: ['x', 'y'] },
    { username: 'b', operatorGroups: [] },
  ]
  expect(missingOperatorGroups(users, ['x'])).toEqual([
    "User a belongs to the operator group y, which doesn't exist.",
  ])
})
