import { fieldOps } from './configOps'
import { pemBody, storedPrivateKey, type PrivateKeyValues } from './pem'
import { pkiCAPath } from './pkiParse'
import type { PKICertificateAuthority } from './pkiTypes'
import type { ConfigOp } from './vyosApi'

export interface PKICAFormValues extends PrivateKeyValues {
  description: string
  certificate: string
  crls: string[]
  systemInstall: boolean
  revoked: boolean
}

export function blankCAFormValues(): PKICAFormValues {
  return {
    description: '',
    certificate: '',
    privateKey: undefined,
    passwordProtected: false,
    crls: [],
    systemInstall: false,
    revoked: false,
  }
}

export function caToFormValues(ca: PKICertificateAuthority): PKICAFormValues {
  return {
    description: ca.description ?? '',
    certificate: ca.certificate ?? '',
    privateKey: undefined,
    passwordProtected: ca.passwordProtected,
    crls: ca.crls,
    systemInstall: ca.systemInstall,
    revoked: ca.revoked,
  }
}

export function caFormToOps(
  name: string,
  before: PKICertificateAuthority | undefined,
  values: PKICAFormValues,
): ConfigOp[] {
  const base = pkiCAPath(name)
  const ops = fieldOps(
    base,
    stored(before ? caToFormValues(before) : blankCAFormValues()),
    stored(values),
    {
      description: ['description'],
      certificate: ['certificate'],
      privateKey: ['private', 'key'],
      passwordProtected: ['private', 'password-protected'],
      crls: ['crl'],
      systemInstall: ['system-install'],
      revoked: ['revoke'],
    },
    [['private']],
  )
  // VyOS accepts a CA without any options.
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

function stored(values: PKICAFormValues): PKICAFormValues {
  return {
    ...values,
    ...storedPrivateKey(values),
    certificate: pemBody(values.certificate, 'certificate'),
    crls: values.crls.map((crl) => pemBody(crl, 'crl')),
  }
}
