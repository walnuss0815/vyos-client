import { expect, it } from 'vitest'
import { tftpConfigToFormValues, tftpServerFormToOps } from './serviceTftpForm'
import { blankTFTPServerConfig } from './serviceTftpTypes'

it('queues the differences of all fields and listen addresses', () => {
  const before = tftpConfigToFormValues({
    ...blankTFTPServerConfig(),
    directory: '/config/tftp',
    listenAddresses: [{ address: '192.0.2.1' }, { address: '192.0.2.2', vrf: 'red' }],
  })
  const after = {
    directory: '/config/boot',
    allowUpload: true,
    port: '6969',
    listenAddresses: [
      { address: '192.0.2.2', vrf: '' },
      { address: '2001:db8::1', vrf: '' },
    ],
  }
  const path = (...rest: string[]) => ['service', 'tftp-server', ...rest]

  expect(tftpServerFormToOps(before, before)).toEqual([])
  expect(tftpServerFormToOps(before, after)).toEqual([
    { op: 'set', path: path('directory'), value: '/config/boot' },
    { op: 'set', path: path('allow-upload') },
    { op: 'set', path: path('port'), value: '6969' },
    { op: 'delete', path: path('listen-address', '192.0.2.1') },
    { op: 'delete', path: path('listen-address', '192.0.2.2', 'vrf') },
    { op: 'set', path: path('listen-address', '2001:db8::1') },
  ])
})
