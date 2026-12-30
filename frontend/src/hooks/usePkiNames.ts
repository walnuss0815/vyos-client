import { useMemo } from 'react'
import { parsePKIConfig, pkiCAPath, pkiCertificatePath, pkiDHPath, pkiKeyPairPath, pkiOpensshPath } from '../lib/pkiParse'
import { openvpnKeyPath, parseOpenvpnKeys } from '../lib/openvpnKeyForm'
import { useQueuedConfig } from './useQueuedConfig'

interface PkiNames {
  /** With their private key. */
  certificates: string[]
  cas: string[]
  privateKeys: string[]
  publicKeys: string[]
  dhParams: string[]
  opensshKeys: string[]
  /** Those of `opensshKeys` with their private key. */
  opensshKeyPairs: string[]
  /** The shared secrets of OpenVPN. */
  openvpnKeys: string[]
  /** Those of `certificates` whose private key has a passphrase. */
  protectedCertificates: string[]
}

/** The names of the certificates and keys that a service can use after the
 * commit. Empty if they can't be loaded. */
export function usePkiNames(): PkiNames {
  const { rows } = useQueuedConfig('pki')

  return useMemo(() => {
    const names = <T extends { name: string }>(entries: (T & { queued?: string })[], isUsable: (entry: T) => boolean) =>
      entries.filter((entry) => entry.queued !== 'deleted' && isUsable(entry)).map((entry) => entry.name)
    const certificates = rows(
      (pki) => parsePKIConfig(pki).certificates,
      ({ name }) => pkiCertificatePath(name),
    )
    const keyPairs = rows(
      (pki) => parsePKIConfig(pki).keyPairs,
      ({ name }) => pkiKeyPairPath(name),
    )

    const opensshKeys = rows(
      (pki) => parsePKIConfig(pki).opensshKeys,
      ({ name }) => pkiOpensshPath(name),
    )

    return {
      certificates: names(
        certificates,
        ({ certificate, hasPrivateKey, acme }) => (!!certificate && hasPrivateKey) || acme.domainNames.length > 0,
      ),
      cas: names(
        rows(
          (pki) => parsePKIConfig(pki).cas,
          ({ name }) => pkiCAPath(name),
        ),
        ({ certificate }) => !!certificate,
      ),
      privateKeys: names(keyPairs, ({ hasPrivateKey }) => hasPrivateKey),
      publicKeys: names(keyPairs, ({ hasPublicKey }) => hasPublicKey),
      dhParams: names(
        rows(
          (pki) => parsePKIConfig(pki).dhParams,
          ({ name }) => pkiDHPath(name),
        ),
        () => true,
      ),
      opensshKeys: names(opensshKeys, ({ hasPublicKey }) => hasPublicKey),
      opensshKeyPairs: names(opensshKeys, ({ hasPublicKey, hasPrivateKey }) => hasPublicKey && hasPrivateKey),
      openvpnKeys: names(
        rows(parseOpenvpnKeys, ({ name }) => openvpnKeyPath(name)),
        ({ hasKey }) => hasKey,
      ),
      protectedCertificates: names(certificates, ({ passwordProtected }) => passwordProtected),
    }
  }, [rows])
}
