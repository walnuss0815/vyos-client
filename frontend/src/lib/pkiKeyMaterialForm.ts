import { fieldOps, type Secret } from './configOps'
import { pemBody, storedPrivateKey, type PrivateKeyValues } from './pem'
import { pkiDHPath, pkiKeyPairPath } from './pkiParse'
import type { PKIDHParams, PKIKeyPair } from './pkiTypes'
import type { ConfigOp } from './vyosApi'

export interface PKIKeyPairFormValues extends PrivateKeyValues {
  /** Not a secret, but masked like one, see pkiTypes.ts. */
  publicKey: Secret
}

export function blankKeyPairFormValues(): PKIKeyPairFormValues {
  return { publicKey: undefined, privateKey: undefined, passwordProtected: false }
}

export function keyPairToFormValues(keyPair: PKIKeyPair): PKIKeyPairFormValues {
  return { ...blankKeyPairFormValues(), passwordProtected: keyPair.passwordProtected }
}

export function keyPairFormToOps(
  name: string,
  before: PKIKeyPair | undefined,
  values: PKIKeyPairFormValues,
): ConfigOp[] {
  const base = pkiKeyPairPath(name)
  const ops = fieldOps<PKIKeyPairFormValues>(
    base,
    before ? keyPairToFormValues(before) : blankKeyPairFormValues(),
    { publicKey: values.publicKey && pemBody(values.publicKey, 'publicKey'), ...storedPrivateKey(values) },
    {
      publicKey: ['public', 'key'],
      privateKey: ['private', 'key'],
      passwordProtected: ['private', 'password-protected'],
    },
    [['public'], ['private']],
  )
  // VyOS accepts a key pair without any options.
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

export function dhFormToOps(name: string, before: PKIDHParams | undefined, parameters: string): ConfigOp[] {
  return fieldOps(
    pkiDHPath(name),
    { parameters: pemBody(before?.parameters ?? '', 'dh') },
    { parameters: pemBody(parameters, 'dh') },
    { parameters: ['parameters'] },
  )
}
