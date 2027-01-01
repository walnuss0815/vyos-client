import {
  blankAcmeSettings,
  blankX509Defaults,
  type PKICertificate,
  type PKICertificateAuthority,
  type PKIConfig,
  type PKIDHParams,
  type PKIKeyPair,
  type PKIOpensshKey,
  type PKIX509Defaults,
} from './pkiTypes'
import { isRecord, asString, asStringArray, child, isFlagPresent } from './configTree'

// --- certificate authorities -----------------------------------------

function parseCA(name: string, raw: unknown): PKICertificateAuthority {
  const privateRoot = child(raw, 'private')
  return {
    name,
    description: asString(child(raw, 'description')),
    certificate: asString(child(raw, 'certificate')),
    hasPrivateKey: child(privateRoot, 'key') !== undefined,
    passwordProtected: isFlagPresent(privateRoot, 'password-protected'),
    crls: asStringArray(child(raw, 'crl')),
    systemInstall: isFlagPresent(raw, 'system-install'),
    revoked: isFlagPresent(raw, 'revoke'),
  }
}

function parseCAs(root: unknown): PKICertificateAuthority[] {
  if (!isRecord(root)) return []
  return Object.entries(root)
    .map(([name, raw]) => parseCA(name, raw))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// --- certificates ------------------------------------------------------

function parseCertificate(name: string, raw: unknown): PKICertificate {
  const privateRoot = child(raw, 'private')
  const acmeRoot = child(raw, 'acme')
  return {
    name,
    description: asString(child(raw, 'description')),
    certificate: asString(child(raw, 'certificate')),
    hasPrivateKey: child(privateRoot, 'key') !== undefined,
    passwordProtected: isFlagPresent(privateRoot, 'password-protected'),
    revoked: isFlagPresent(raw, 'revoke'),
    acme: isRecord(acmeRoot)
      ? {
          domainNames: asStringArray(child(acmeRoot, 'domain-name')),
          email: asString(child(acmeRoot, 'email')),
          listenAddress: asString(child(acmeRoot, 'listen-address')),
          rsaKeySize: asString(child(acmeRoot, 'rsa-key-size')),
          url: asString(child(acmeRoot, 'url')),
        }
      : blankAcmeSettings(),
  }
}

function parseCertificates(root: unknown): PKICertificate[] {
  if (!isRecord(root)) return []
  return Object.entries(root)
    .map(([name, raw]) => parseCertificate(name, raw))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// --- DH params / key-pairs ------------------------------------------

function parseDHParams(root: unknown): PKIDHParams[] {
  if (!isRecord(root)) return []
  return Object.entries(root)
    .map(([name, raw]) => ({ name, parameters: asString(child(raw, 'parameters')) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function parseKeyPair(name: string, raw: unknown): PKIKeyPair {
  const privateRoot = child(raw, 'private')
  return {
    name,
    hasPublicKey: child(child(raw, 'public'), 'key') !== undefined,
    hasPrivateKey: child(privateRoot, 'key') !== undefined,
    passwordProtected: isFlagPresent(privateRoot, 'password-protected'),
  }
}

function parseKeyPairs(root: unknown): PKIKeyPair[] {
  if (!isRecord(root)) return []
  return Object.entries(root)
    .map(([name, raw]) => parseKeyPair(name, raw))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function parseOpensshKeys(root: unknown): PKIOpensshKey[] {
  return parseKeyPairs(root).map((pair) => ({
    ...pair,
    type: asString(child(child(child(root, pair.name), 'public'), 'type')) ?? '',
  }))
}

// --- x509 defaults -----------------------------------------------------

function parseX509Defaults(pki: unknown): PKIX509Defaults {
  const defaultRoot = child(child(pki, 'x509'), 'default')
  if (defaultRoot === undefined) return blankX509Defaults()
  return {
    country: asString(child(defaultRoot, 'country')),
    state: asString(child(defaultRoot, 'state')),
    locality: asString(child(defaultRoot, 'locality')),
    organization: asString(child(defaultRoot, 'organization')),
  }
}

// --- top level -------------------------------------------------------------

export function parsePKIConfig(pki: unknown): PKIConfig {
  return {
    cas: parseCAs(child(pki, 'ca')),
    certificates: parseCertificates(child(pki, 'certificate')),
    dhParams: parseDHParams(child(pki, 'dh')),
    keyPairs: parseKeyPairs(child(pki, 'key-pair')),
    opensshKeys: parseOpensshKeys(child(pki, 'openssh')),
    x509Defaults: parseX509Defaults(pki),
  }
}

/** What VyOS doesn't accept as the name of a CA, a certificate or DH parameters. */
export function pkiNameError(name: string): string | undefined {
  if (!/^[-_a-zA-Z0-9][-\w.+]*$/.test(name)) return 'Use only letters, digits, dots, -, _ and +.'
}

/** The CAs on the router that a service also needs, because they signed a chosen
 * CA and none of its issuers is chosen. Nothing for a CA that the router doesn't
 * know yet (it is only queued), because the app can't tell who signed it. */
export function unchosenIssuers(chosen: string[], expiry: Map<string, { issuedBy?: string[] }>): string[] {
  const missing = chosen.flatMap((name) => {
    const issuers = expiry.get(name)?.issuedBy ?? []
    return issuers.some((issuer) => chosen.includes(issuer)) ? [] : issuers
  })
  return [...new Set(missing)]
}

// --- path builders -----------------------------------------------------

export function pkiCAPath(name: string, ...rest: string[]): string[] {
  return ['pki', 'ca', name, ...rest]
}

export function pkiCertificatePath(name: string, ...rest: string[]): string[] {
  return ['pki', 'certificate', name, ...rest]
}

export function pkiDHPath(name: string, ...rest: string[]): string[] {
  return ['pki', 'dh', name, ...rest]
}

export function pkiKeyPairPath(name: string, ...rest: string[]): string[] {
  return ['pki', 'key-pair', name, ...rest]
}

export function pkiOpensshPath(name: string, ...rest: string[]): string[] {
  return ['pki', 'openssh', name, ...rest]
}

export function pkiX509DefaultsPath(...rest: string[]): string[] {
  return ['pki', 'x509', 'default', ...rest]
}
