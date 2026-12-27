import { entryOps, fieldOps } from './configOps'
import { tftpServerPath } from './serviceTftpParse'
import type { TFTPServerConfig } from './serviceTftpTypes'
import type { ConfigOp } from './vyosApi'

export interface TFTPListenAddressFormValues {
  address: string
  vrf: string
}

export interface TFTPServerFormValues {
  directory: string
  allowUpload: boolean
  port: string
  listenAddresses: TFTPListenAddressFormValues[]
}

export function tftpConfigToFormValues(config: TFTPServerConfig): TFTPServerFormValues {
  return {
    directory: config.directory ?? '',
    allowUpload: config.allowUpload,
    port: config.port ?? '',
    listenAddresses: config.listenAddresses.map(({ address, vrf = '' }) => ({ address, vrf })),
  }
}

export function tftpServerFormToOps(before: TFTPServerFormValues, after: TFTPServerFormValues): ConfigOp[] {
  return [
    ...fieldOps(tftpServerPath(), before, after, {
      directory: ['directory'],
      allowUpload: ['allow-upload'],
      port: ['port'],
    }),
    ...entryOps({
      path: tftpServerPath('listen-address'),
      id: 'address',
      before: before.listenAddresses,
      after: after.listenAddresses,
      blank: { vrf: '' },
      fields: { vrf: ['vrf'] },
    }),
  ]
}
