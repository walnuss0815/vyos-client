import { expect, it } from 'vitest'
import { backupFileError, backupRelease } from './backupFile'

const FOOTER = `
// Warning: Do not remove the following line.
// vyos-config-version: "system@33:vrf@4"
// Release version: 2026.12.24-0014-rolling

`
const CONFIG = `system {\n    host-name "r1"\n}\n${FOOTER}`

it('accepts what VyOS writes', () => {
  expect(backupFileError(CONFIG)).toBeUndefined()
  expect(backupRelease(CONFIG)).toBe('2026.12.24-0014-rolling')
  expect(backupRelease(CONFIG.replaceAll('\n', '\r\n'))).toBe('2026.12.24-0014-rolling')
  expect(
    backupRelease(
      'system {\n}\n/* Warning: Do not remove the following line. */\n/* === vyatta-config-version: "system@10" === */\n/* Release version: 1.2.8 */\n',
    ),
  ).toBe('1.2.8')
})

it.each([
  ['a masked file', CONFIG.replace('r1', '••••••••'), /are masked/],
  ['masked commands', "set system password '••••••••'\n", /are masked/],
  ['commands', "\nset system host-name 'r1'\n", /contains commands/],
  ['a file without its version', CONFIG.replace(FOOTER, ''), /isn't a complete/],
  ['a file that was cut off', CONFIG.slice(0, CONFIG.indexOf('// Release')), /isn't a complete/],
  ['another kind of file', '{"system": {}}', /isn't a complete/],
  ['an empty file', '', /isn't a complete/],
])('refuses %s', (_name, content, message) => {
  expect(backupFileError(content)).toMatch(message)
})
