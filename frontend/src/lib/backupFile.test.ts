import { expect, it } from 'vitest'
import { backupFileError, backupHttpsApi, backupRelease } from './backupFile'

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

const API = '        api {\n            keys {\n            }\n        }\n'
const service = (inside: string) => `service {\n${inside}}\nsystem {\n    https {\n        api {\n        }\n    }\n}\n${FOOTER}`

it.each([
  ['the API', service(`    https {\n${API}    }\n`), 'api'],
  ['tabs', service('\thttps {\n\t\tapi {\n\t\t}\n\t}\n'), 'api'],
  ['CRLF', service(`    https {\n${API}    }\n`).replaceAll('\n', '\r\n'), 'api'],
  ['one line', `service { https { api { } } }\n${FOOTER}`, 'api'],
  ['a flag without braces', service('    https {\n        api\n    }\n'), 'api'],
  ['a value with slashes', service('    https {\n        virtual-host http://x\n        api {\n        }\n    }\n'), 'api'],
  ['HTTPS without the API', service('    https {\n        listen-address 192.0.2.1\n    }\n'), 'https'],
  ['other services', service('    ntp {\n    }\n'), 'none'],
  ['the words below another node', service('    ntp {\n        https {\n            api {\n            }\n        }\n    }\n'), 'none'],
  ['no service block', CONFIG, 'none'],
  ['comments', service('    /* https { api { } } */\n    ntp {\n    } // service https api\n'), 'none'],
  ['an escaped quote', service(`    ntp {\n        description "5\\" disk"\n    }\n    https {\n${API}    }\n`), 'api'],
  ['two escaped quotes', service(`    ntp {\n        description "a \\"b\\" c"\n    }\n    https {\n${API}    }\n`), 'api'],
  ['a value that ends in a backslash', service(`    ntp {\n        description "path\\\\"\n    }\n    https {\n${API}    }\n`), 'api'],
  ['escaped quotes above and below', service(`    ntp {\n        description "\\"x"\n    }\n    https {\n${API}    }\n    ssh {\n        description "y\\""\n    }\n`), 'api'],
  ['an escaped quote that hides the words', service('    ntp {\n        description "a\\" https { api { } }"\n    }\n'), 'none'],
  ['values', service('    ntp {\n        description "https {\n api {\n }"\n        server \'service https api\'\n    }\n'), 'none'],
])('reads the HTTPS API of a file with %s', (_name, content, expected) => {
  expect(backupHttpsApi(content)).toBe(expected)
})
