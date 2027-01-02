import { SimpleGrid } from '@mantine/core'
import { ipAddressError, prefixError } from '../../lib/fieldChecks'
import { ipv4ToInt } from '../../lib/ipv4'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { fieldOf, type FormState } from '../../lib/formFields'
import { anyPrefixError } from '../../lib/vpnFields'
import {
  blankRemoteAccessPool,
  remoteAccessPath,
  remoteAccessPoolToOps,
  type Connection,
  type RemoteAccessPool,
} from '../../lib/vpnRemoteAccessForm'
import type { Column } from '../DataTable'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import TextField from '../TextField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'

const columns: Column<RemoteAccessPool>[] = [
  { label: 'Name', render: (pool) => pool.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Addresses',
    render: (pool) => pool.prefix || `${pool.rangeStart || '?'} to ${pool.rangeStop || '?'}`,
    mono: true,
  },
  { label: 'DNS servers', render: (pool) => pool.nameServers.join(', '), mono: true },
]

interface RemoteAccessPoolListProps {
  pools: Queued<RemoteAccessPool>[]
  connections: Queued<Connection>[]
}

/** The addresses that IKEv2 clients get. */
export default function RemoteAccessPoolList({ pools, connections }: RemoteAccessPoolListProps) {
  function warning({ name }: RemoteAccessPool) {
    const users = connections.filter((other) => other.queued !== 'deleted' && other.pools.includes(name))
    if (users.length === 0) return
    return `Still used by connection ${users.map((user) => user.name).join(', ')}. VyOS rejects the commit until no connection uses it.`
  }

  return (
    <EntryList
      title="Address pools"
      noun="address pool"
      area="IPsec"
      rows={pools}
      path={(name) => remoteAccessPath('pool', name)}
      columns={columns}
      warning={warning}
      form={(pool, onClose) => (
        <EntryDrawer
          noun="address pool"
          area="IPsec"
          namePlaceholder="staff"
          checkName={(name) => {
            if (['dhcp', 'radius'].includes(name)) return 'This name has a special meaning. Choose another one.'
            return /\s/.test(name) ? 'Leave out the spaces.' : undefined
          }}
          entry={pool}
          blank={blankRemoteAccessPool()}
          rows={pools}
          toOps={remoteAccessPoolToOps}
          onClose={onClose}
        >
          {(form) => <PoolFields {...form} />}
        </EntryDrawer>
      )}
    />
  )
}

function PoolFields(form: FormState<RemoteAccessPool>) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const [prefix, start, stop] = [values.prefix.trim(), values.rangeStart.trim(), values.rangeStop.trim()]
  const isIpv6 = (prefix || start).includes(':')

  function networkError() {
    if (prefix && (start || stop)) return 'Enter a network or a range, not both.'
    if (submitted && !prefix && !start && !stop) return 'Enter a network, or a range below.'
    return anyPrefixError(prefix)
  }

  function rangeError(own: string) {
    if (submitted && !own && (start || stop)) return 'Enter both ends of the range.'
    if (own) return ipAddressError(own, start.includes(':') ? 'IPv6' : 'IPv4')
  }

  function stopError() {
    const [from, to] = [ipv4ToInt(start), ipv4ToInt(stop)]
    if (from !== undefined && to !== undefined && to < from) return 'Has to come after the first address.'
    return rangeError(stop)
  }

  return (
    <>
      <TextField label="Network" placeholder="10.10.0.0/24" {...field('prefix')} error={networkError()} />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Or from"
          placeholder="10.10.0.10"
          {...field('rangeStart')}
          error={rangeError(start)}
        />
        <TextField label="To" placeholder="10.10.0.99" {...field('rangeStop')} error={stopError()} />
      </SimpleGrid>
      <ListField
        label="DNS servers"
        placeholder="none"
        {...field('nameServers')}
        check={(server) => ipAddressError(server, isIpv6 ? 'IPv6' : 'IPv4')}
        error={values.nameServers.length > 2 && 'VyOS accepts at most two.'}
        hint="At most two, of the same IP version as the addresses."
      />
      <OptionalFieldset legend="Other options" empty={values.excluded.length === 0}>
        <ListField
          label="Not through the VPN"
          placeholder="none"
          {...field('excluded')}
          check={(network) => prefixError(network, isIpv6)}
          hint="Networks that clients keep reaching without the VPN. Not all clients follow this."
        />
      </OptionalFieldset>
    </>
  )
}
