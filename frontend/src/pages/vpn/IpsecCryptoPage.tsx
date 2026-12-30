import { Badge } from '@mantine/core'
import type { Column } from '../../components/DataTable'
import LoadState from '../../components/LoadState'
import EspGroupForm from '../../components/vpn/EspGroupForm'
import IkeGroupForm from '../../components/vpn/IkeGroupForm'
import SharedKeyList from '../../components/vpn/SharedKeyList'
import EntryList from '../../components/EntryList'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import {
  cryptoGroupPath,
  describeProposal,
  parseCryptoGroupUses,
  parseEspGroups,
  parseIkeGroups,
  parseSharedKeys,
  sharedKeyPath,
  type CryptoGroupKind,
  type EspGroup,
  type IkeGroup,
  type SharedKeyKind,
} from '../../lib/vpnCryptoForm'
import { ipsecPath } from '../../lib/vpnIpsecForm'

export default function IpsecCryptoPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('vpn')
  const { has } = useRouterOptions()
  const ikeGroups = rows(parseIkeGroups, ({ name }) => cryptoGroupPath('ike-group', name))
  const espGroups = rows(parseEspGroups, ({ name }) => cryptoGroupPath('esp-group', name))
  const { uses } = node((vpn) => ({ uses: parseCryptoGroupUses(vpn) }), ipsecPath())
  const keys = (kind: SharedKeyKind) =>
    rows(
      (vpn) => parseSharedKeys(vpn, kind),
      ({ name }) => sharedKeyPath(kind, name),
    )

  function usersOf(kind: CryptoGroupKind, name: string) {
    return uses
      .filter((use) => use.kind === kind && use.group === name)
      .map((use) => use.user)
      .join(', ')
  }

  function groupColumns<T extends IkeGroup | EspGroup>(kind: CryptoGroupKind, extra: Column<T>): Column<T>[] {
    return [
      { label: 'Name', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
      extra,
      {
        label: 'Proposals',
        render: (group) => group.proposals.map((proposal) => describeProposal(kind, proposal)).join(', ') || 'none',
        mono: true,
      },
      { label: 'Used by', render: (group) => usersOf(kind, group.name) || 'nothing' },
    ]
  }

  function warning(kind: CryptoGroupKind, name: string) {
    const users = usersOf(kind, name)
    if (users) return `Still used by ${users}. VyOS rejects the commit until nothing uses the group.`
  }

  function inUseBadge(kind: CryptoGroupKind, { name, queued }: Queued<{ name: string }>) {
    return queued === 'deleted' && usersOf(kind, name) && <Badge color="red">Still in use</Badge>
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <EntryList
        title="IKE groups"
        help="How two sides check each other and agree on keys. They need a proposal in common."
        noun="IKE group"
        area="IPsec"
        rows={ikeGroups}
        path={(name) => cryptoGroupPath('ike-group', name)}
        columns={groupColumns<IkeGroup>('ike-group', {
          label: 'IKE version',
          render: (group) => group.keyExchange || 'both',
        })}
        badges={(group) => inUseBadge('ike-group', group)}
        warning={(group) => warning('ike-group', group.name)}
        form={(group, onClose) => <IkeGroupForm group={group} groups={ikeGroups} onClose={onClose} />}
      />
      <EntryList
        title="ESP groups"
        help="How the traffic in a tunnel is encrypted. Both sides need a proposal in common."
        noun="ESP group"
        area="IPsec"
        rows={espGroups}
        path={(name) => cryptoGroupPath('esp-group', name)}
        columns={groupColumns<EspGroup>('esp-group', { label: 'Mode', render: (group) => group.mode || 'tunnel' })}
        badges={(group) => inUseBadge('esp-group', group)}
        warning={(group) => warning('esp-group', group.name)}
        form={(group, onClose) => <EspGroupForm group={group} groups={espGroups} onClose={onClose} />}
      />
      <SharedKeyList kind="psk" keys={keys('psk')} />
      {has(ipsecPath('authentication', 'ppk')) && <SharedKeyList kind="ppk" keys={keys('ppk')} />}
    </LoadState>
  )
}
