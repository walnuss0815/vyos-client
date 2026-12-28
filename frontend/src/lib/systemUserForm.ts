import { entryOps, fieldOps, type Secret } from './configOps'
import { userPath } from './systemParse'
import type { SystemUser } from './systemTypes'
import type { ConfigOp } from './vyosApi'

export interface PublicKeyFormValues {
  identifier: string
  type: string
  /** Blank leaves the key of an existing entry as it is. */
  key: string
  options: string
}

/** The names in SSH certificates, and those of operator groups. */
export const loginNameError = (name: string) =>
  /^[-_a-zA-Z0-9.]{1,100}$/.test(name) ? undefined : 'Use only letters, digits, dots, - and _.'

export function homeDirectoryError(input: string): string | undefined {
  const path = input.trim()
  if (path && !/^(\/[-a-zA-Z_0-9.]+)+\/?$/.test(path)) return 'Enter a path like /home/alice.'
}

export interface SystemUserFormValues {
  fullName: string
  disabled: boolean
  password: Secret
  publicKeys: PublicKeyFormValues[]
  otpKey: Secret
  otpWindow: string
  otpRateLimit: string
  otpRateTime: string
  principals: string[]
  homeDirectory: string
  operatorGroups: string[]
}

export function blankUserFormValues(): SystemUserFormValues {
  return {
    fullName: '',
    disabled: false,
    password: undefined,
    publicKeys: [],
    otpKey: undefined,
    otpWindow: '',
    otpRateLimit: '',
    otpRateTime: '',
    principals: [],
    homeDirectory: '',
    operatorGroups: [],
  }
}

export function userToFormValues(user: SystemUser): SystemUserFormValues {
  return {
    fullName: user.fullName ?? '',
    disabled: user.disabled,
    password: undefined,
    publicKeys: user.publicKeys.map(({ identifier, type = '', options = '' }) => ({
      identifier,
      type,
      key: '',
      options,
    })),
    otpKey: undefined,
    otpWindow: user.otpWindow ?? '',
    otpRateLimit: user.otpRateLimit ?? '',
    otpRateTime: user.otpRateTime ?? '',
    principals: user.principals,
    homeDirectory: user.homeDirectory ?? '',
    operatorGroups: user.operatorGroups,
  }
}

const NO_OTP = { otpKey: null, otpWindow: '', otpRateLimit: '', otpRateTime: '' }

export function userFormToOps(
  username: string,
  before: SystemUser | undefined,
  after: SystemUserFormValues,
): ConfigOp[] {
  const old = before ? userToFormValues(before) : blankUserFormValues()
  const base = userPath(username)

  const ops = [
    ...fieldOps(
      base,
      old,
      { ...after, password: after.password ?? undefined, ...(after.otpKey === null ? NO_OTP : {}) },
      {
        fullName: ['full-name'],
        disabled: ['disable'],
        password: ['authentication', 'plaintext-password'],
        otpKey: ['authentication', 'otp', 'key'],
        otpWindow: ['authentication', 'otp', 'window-size'],
        otpRateLimit: ['authentication', 'otp', 'rate-limit'],
        otpRateTime: ['authentication', 'otp', 'rate-time'],
        principals: ['authentication', 'principal'],
        homeDirectory: ['home-directory'],
        operatorGroups: ['operator', 'group'],
      },
      // VyOS rejects an operator without a group.
      [['operator'], ['authentication', 'otp']],
    ),
    ...(after.password === null && before ? passwordDeletions(before) : []),
    ...entryOps({
      path: [...base, 'authentication', 'public-keys'],
      id: 'identifier',
      before: old.publicKeys.map(withoutQuotes),
      after: after.publicKeys.map(withoutQuotes),
      blank: { type: '', key: '', options: '' },
      fields: { type: ['type'], key: ['key'], options: ['options'] },
    }),
  ]
  return before || ops.length > 0 ? ops : [{ op: 'set', path: base }]
}

/** The options as VyOS stores them, see parseUsers. */
const withoutQuotes = <T extends { options: string }>(key: T): T => ({
  ...key,
  options: key.options.replaceAll('"', '&quot;'),
})

/** VyOS turns a new password into a hash at the commit, so there can be a
 * hash, a queued password or both. */
function passwordDeletions({ username, hasPassword, hasPlaintextPassword }: SystemUser): ConfigOp[] {
  const leaves = [hasPassword && 'encrypted-password', hasPlaintextPassword && 'plaintext-password']
  return leaves
    .filter((leaf) => leaf !== false)
    .map((leaf) => ({ op: 'delete', path: userPath(username, 'authentication', leaf) }))
}
