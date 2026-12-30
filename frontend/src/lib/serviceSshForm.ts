import { fieldOps, readFields, type FieldPaths } from './configOps'
import { asArray, child } from './configTree'
import type { ConfigOp } from './vyosApi'

export const SSH_LOG_LEVELS = ['quiet', 'fatal', 'error', 'info', 'verbose']

// Other versions of VyOS know other algorithms, so these are only suggested.
export const SSH_CIPHERS = [
  'chacha20-poly1305@openssh.com',
  'aes256-gcm@openssh.com',
  'aes128-gcm@openssh.com',
  'aes256-ctr',
  'aes192-ctr',
  'aes128-ctr',
]
export const SSH_KEY_ALGORITHMS = [
  'ssh-ed25519',
  'ssh-ed25519-cert-v01@openssh.com',
  'sk-ssh-ed25519@openssh.com',
  'sk-ssh-ed25519-cert-v01@openssh.com',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp256-cert-v01@openssh.com',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp384-cert-v01@openssh.com',
  'ecdsa-sha2-nistp521',
  'ecdsa-sha2-nistp521-cert-v01@openssh.com',
  'sk-ecdsa-sha2-nistp256@openssh.com',
  'sk-ecdsa-sha2-nistp256-cert-v01@openssh.com',
  'rsa-sha2-512',
  'rsa-sha2-512-cert-v01@openssh.com',
  'rsa-sha2-256',
  'rsa-sha2-256-cert-v01@openssh.com',
]
export const SSH_KEY_EXCHANGES = [
  'curve25519-sha256',
  'curve25519-sha256@libssh.org',
  'ecdh-sha2-nistp521',
  'ecdh-sha2-nistp384',
  'ecdh-sha2-nistp256',
  'diffie-hellman-group18-sha512',
  'diffie-hellman-group16-sha512',
  'diffie-hellman-group14-sha256',
  'diffie-hellman-group-exchange-sha256',
]
export const SSH_MACS = [
  'hmac-sha2-512-etm@openssh.com',
  'hmac-sha2-256-etm@openssh.com',
  'umac-128-etm@openssh.com',
  'hmac-sha2-512',
  'hmac-sha2-256',
  'umac-128@openssh.com',
]

export interface SshValues {
  ports: string[]
  listenAddresses: string[]
  vrfs: string[]
  disablePasswordAuthentication: boolean
  fidoPinRequired: boolean
  fidoTouchRequired: boolean
  trustedUserCA: string
  allowUsers: string[]
  allowGroups: string[]
  denyUsers: string[]
  denyGroups: string[]
  dynamicProtection: boolean
  blockTime: string
  detectTime: string
  threshold: string
  allowFrom: string[]
  ciphers: string[]
  keyExchanges: string[]
  macs: string[]
  hostkeyAlgorithms: string[]
  pubkeyAlgorithms: string[]
  rekeyData: string
  rekeyTime: string
  disableHostValidation: boolean
  keepaliveInterval: string
  loglevel: string
}

export interface SshConfig extends SshValues {
  enabled: boolean
}

const BLANK: SshValues = {
  ports: [],
  listenAddresses: [],
  vrfs: [],
  disablePasswordAuthentication: false,
  fidoPinRequired: false,
  fidoTouchRequired: false,
  trustedUserCA: '',
  allowUsers: [],
  allowGroups: [],
  denyUsers: [],
  denyGroups: [],
  dynamicProtection: false,
  blockTime: '',
  detectTime: '',
  threshold: '',
  allowFrom: [],
  ciphers: [],
  keyExchanges: [],
  macs: [],
  hostkeyAlgorithms: [],
  pubkeyAlgorithms: [],
  rekeyData: '',
  rekeyTime: '',
  disableHostValidation: false,
  keepaliveInterval: '',
  loglevel: '',
}

const PATHS: FieldPaths<SshValues> = {
  ports: ['port'],
  listenAddresses: ['listen-address'],
  vrfs: ['vrf'],
  disablePasswordAuthentication: ['disable-password-authentication'],
  fidoPinRequired: ['fido', 'pin-required'],
  fidoTouchRequired: ['fido', 'touch-required'],
  trustedUserCA: ['trusted-user-ca'],
  allowUsers: ['access-control', 'allow', 'user'],
  allowGroups: ['access-control', 'allow', 'group'],
  denyUsers: ['access-control', 'deny', 'user'],
  denyGroups: ['access-control', 'deny', 'group'],
  dynamicProtection: ['dynamic-protection'],
  blockTime: ['dynamic-protection', 'block-time'],
  detectTime: ['dynamic-protection', 'detect-time'],
  threshold: ['dynamic-protection', 'threshold'],
  allowFrom: ['dynamic-protection', 'allow-from'],
  ciphers: ['cipher'],
  keyExchanges: ['key-exchange'],
  macs: ['mac'],
  hostkeyAlgorithms: ['hostkey-algorithm'],
  pubkeyAlgorithms: ['pubkey-accepted-algorithm'],
  rekeyData: ['rekey', 'data'],
  rekeyTime: ['rekey', 'time'],
  disableHostValidation: ['disable-host-validation'],
  keepaliveInterval: ['client-keepalive-interval'],
  loglevel: ['loglevel'],
}

export const sshPath = () => ['service', 'ssh']

export function parseSsh(node: unknown): SshConfig {
  // Until 2025.11, the option was called `ciphers`.
  const ciphers = asArray(child(node, 'cipher') ?? child(node, 'ciphers'))
  return { ...readFields(node, BLANK, PATHS), ciphers, enabled: node !== undefined }
}

/** `cipher` is what the router calls the option for the ciphers. */
export function sshToOps(before: SshValues, after: SshValues, cipher: 'cipher' | 'ciphers' = 'cipher'): ConfigOp[] {
  const { blockTime, detectTime, threshold, allowFrom } = before
  // Its options go with the node. Queued on their own, they would bring it back.
  const values = after.dynamicProtection ? after : { ...after, blockTime, detectTime, threshold, allowFrom }
  return fieldOps(sshPath(), before, values, { ...PATHS, ciphers: [cipher] }, [['rekey']])
}
