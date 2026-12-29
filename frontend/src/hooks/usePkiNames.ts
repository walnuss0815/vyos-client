import { useMemo } from 'react'
import { childEntries } from '../lib/configTree'
import { parsePKIConfig, pkiCAPath, pkiCertificatePath, pkiDHPath, pkiKeyPairPath } from '../lib/pkiParse'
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
      opensshKeys: names(
        rows(
          (pki) => childEntries(pki, 'openssh').map(([name]) => ({ name })),
          ({ name }) => ['pki', 'openssh', name],
        ),
        () => true,
      ),
      openvpnKeys: names(
        rows(parseOpenvpnKeys, ({ name }) => openvpnKeyPath(name)),
        ({ hasKey }) => hasKey,
      ),
      protectedCertificates: names(certificates, ({ passwordProtected }) => passwordProtected),
    }
  }, [rows])
}
