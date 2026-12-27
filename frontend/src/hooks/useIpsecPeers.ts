import { cryptoGroupPath, parseEspGroups, parseIkeGroups, parseSharedKeys, sharedKeyPath } from '../lib/vpnCryptoForm'
import { keptEntries } from '../lib/formFields'
import { parsePeers, peerPath } from '../lib/vpnPeerForm'
import { useQueuedConfig } from './useQueuedConfig'

/** The site-to-site peers, and the groups and keys that will exist after the
 * commit for them to use. */
export function useIpsecPeers() {
  const { rows, ...config } = useQueuedConfig('vpn')

  const choices = {
    ikeGroups: keptEntries(rows(parseIkeGroups, ({ name }) => cryptoGroupPath('ike-group', name))),
    espGroups: keptEntries(rows(parseEspGroups, ({ name }) => cryptoGroupPath('esp-group', name))),
    ppks: keptEntries(
      rows(
        (vpn) => parseSharedKeys(vpn, 'ppk'),
        ({ name }) => sharedKeyPath('ppk', name),
      ),
    ),
  }
  return { ...config, choices, peers: rows(parsePeers, ({ name }) => peerPath(name)) }
}

export type PeerChoices = ReturnType<typeof useIpsecPeers>['choices']
