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

export interface SystemUserFormValues {
  fullName: string
  disabled: boolean
  password: Secret
  publicKeys: PublicKeyFormValues[]
}

export function blankUserFormValues(): SystemUserFormValues {
  return { fullName: '', disabled: false, password: undefined, publicKeys: [] }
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
  }
}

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
      { ...after, password: after.password ?? undefined },
      { fullName: ['full-name'], disabled: ['disable'], password: ['authentication', 'plaintext-password'] },
    ),
    ...(after.password === null && before ? passwordDeletions(before) : []),
    ...entryOps({
      path: [...base, 'authentication', 'public-keys'],
      id: 'identifier',
      before: old.publicKeys,
      after: after.publicKeys,
      blank: { type: '', key: '', options: '' },
      fields: { type: ['type'], key: ['key'], options: ['options'] },
    }),
  ]
  return before || ops.length > 0 ? ops : [{ op: 'set', path: base }]
}

/** VyOS turns a new password into a hash at the commit, so there can be a
 * hash, a queued password or both. */
function passwordDeletions({ username, hasPassword, hasPlaintextPassword }: SystemUser): ConfigOp[] {
  const leaves = [hasPassword && 'encrypted-password', hasPlaintextPassword && 'plaintext-password']
  return leaves
    .filter((leaf) => leaf !== false)
    .map((leaf) => ({ op: 'delete', path: userPath(username, 'authentication', leaf) }))
}
