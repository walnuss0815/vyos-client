import { fieldOps } from './configOps'
import { pemBody, storedPrivateKey, type PrivateKeyValues } from './pem'
import { pkiCertificatePath } from './pkiParse'
import type { PKICertificate } from './pkiTypes'
import type { ConfigOp } from './vyosApi'

export interface PKICertificateFormValues extends PrivateKeyValues {
  description: string
  certificate: string
  revoked: boolean
  acmeDomainNames: string[]
  acmeEmail: string
  acmeListenAddress: string
  acmeRsaKeySize: string
  acmeUrl: string
}

export function blankCertificateFormValues(): PKICertificateFormValues {
  return {
    description: '',
    certificate: '',
    privateKey: undefined,
    passwordProtected: false,
    revoked: false,
    acmeDomainNames: [],
    acmeEmail: '',
    acmeListenAddress: '',
    acmeRsaKeySize: '',
    acmeUrl: '',
  }
}

export function certificateToFormValues(cert: PKICertificate): PKICertificateFormValues {
  return {
    description: cert.description ?? '',
    certificate: cert.certificate ?? '',
    privateKey: undefined,
    passwordProtected: cert.passwordProtected,
    revoked: cert.revoked,
    acmeDomainNames: cert.acme.domainNames,
    acmeEmail: cert.acme.email ?? '',
    acmeListenAddress: cert.acme.listenAddress ?? '',
    acmeRsaKeySize: cert.acme.rsaKeySize ?? '',
    acmeUrl: cert.acme.url ?? '',
  }
}

/** VyOS requests a certificate as soon as `acme` exists, even if it is empty. */
export function certificateFormToOps(
  name: string,
  before: PKICertificate | undefined,
  values: PKICertificateFormValues,
): ConfigOp[] {
  const base = pkiCertificatePath(name)
  const ops = fieldOps(
    base,
    stored(before ? certificateToFormValues(before) : blankCertificateFormValues()),
    stored(values),
    {
      description: ['description'],
      certificate: ['certificate'],
      privateKey: ['private', 'key'],
      passwordProtected: ['private', 'password-protected'],
      revoked: ['revoke'],
      acmeDomainNames: ['acme', 'domain-name'],
      acmeEmail: ['acme', 'email'],
      acmeListenAddress: ['acme', 'listen-address'],
      acmeRsaKeySize: ['acme', 'rsa-key-size'],
      acmeUrl: ['acme', 'url'],
    },
    [['private'], ['acme']],
  )
  // VyOS accepts a certificate without any options.
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

function stored(values: PKICertificateFormValues): PKICertificateFormValues {
  return { ...values, ...storedPrivateKey(values), certificate: pemBody(values.certificate, 'certificate') }
}
