import { SimpleGrid } from '@mantine/core'
import { numberError, prefixError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import {
  blankClientPool,
  clientPoolPath,
  clientPoolToOps,
  ipv6ClientPoolPath,
  ipv6ClientPoolToOps,
  type AccelPppKind,
  type AccelPppSettings,
  type ClientPool,
  type Ipv6ClientPool,
} from '../../lib/vpnAccelPppForm'
import { fieldOf, keptEntries, missingError } from '../../lib/formFields'
import { clientRangeError, poolNameError } from '../../lib/vpnFields'
import EntriesField from '../EntriesField'
import ListField from '../ListField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'

interface AccelPppPoolsProps {
  kind: AccelPppKind
  name: string
  pools: Queued<ClientPool>[]
  ipv6Pools: Queued<Ipv6ClientPool>[]
  settings: AccelPppSettings
  /** What happens to those who are connected if the server restarts for a change. Asks before a pool is deleted. */
  restartWarning?: string
}

/** The addresses that the clients of an L2TP, PPTP or SSTP server get. */
export default function AccelPppPools({ kind, name, pools, ipv6Pools, settings, restartWarning }: AccelPppPoolsProps) {
  const kept = keptEntries(pools)

  function warning(pool: ClientPool) {
    const uses = kept
      .filter((other) => other.nextPool === pool.name)
      .map((other) => `Pool ${other.name} continues with it.`)
    if (settings.defaultPool === pool.name) uses.unshift('It is the default pool.')
    if (uses.length > 0) return `${uses.join(' ')} VyOS rejects the commit until nothing uses it. ${restartWarning ?? ''}`.trim()
    return restartWarning
  }

  function prefixesError(prefix: string, all: { prefix: string }[], submitted: boolean) {
    if (!prefix) return submitted && 'Enter a prefix.'
    if (all.filter((other) => other.prefix.trim() === prefix).length > 1) return 'Already in the list. Enter another one.'
    return prefixError(prefix, true)
  }

  return (
    <>
      <EntryList
        title="IPv4 pools"
        noun="IPv4 pool"
        area={name}
        rows={pools}
        path={(pool) => clientPoolPath(kind, pool)}
        columns={[
          { label: 'Name', render: (pool) => pool.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
          { label: 'Addresses', render: (pool) => pool.ranges.join(', ') || 'none', mono: true },
          { label: 'Continues with', render: (pool) => pool.nextPool, mono: true },
        ]}
        warning={warning}
        form={(pool, onClose) => (
          <EntryDrawer
            noun="IPv4 pool"
            area={name}
            namePlaceholder="clients"
            checkName={poolNameError}
            entry={pool}
            blank={blankClientPool()}
            rows={pools}
            toOps={(before, after) => clientPoolToOps(kind, before, after)}
            onClose={onClose}
          >
            {(form) => {
              const { values, submitted } = form
              const field = fieldOf(form)
              const others = kept.map((other) => other.name).filter((other) => other !== values.name)
              return (
                <>
                  <ListField
                    label="Addresses"
                    placeholder="192.168.50.10-192.168.50.99"
                    {...field('ranges')}
                    check={clientRangeError}
                    error={
                      submitted && values.nextPool && values.ranges.length === 0 && 'A pool that continues needs addresses.'
                    }
                    hint="Networks, single addresses or ranges."
                  />
                  <SelectField
                    label="Continue with"
                    options={others}
                    empty="No other pool"
                    {...field('nextPool')}
                    error={missingError(values.nextPool, others, 'other pool')}
                    hint="The pool to use when all addresses of this one are taken."
                  />
                </>
              )
            }}
          </EntryDrawer>
        )}
      />
      <EntryList
        title="IPv6 pools"
        noun="IPv6 pool"
        area={name}
        warning={() => restartWarning}
        rows={ipv6Pools}
        path={(pool) => ipv6ClientPoolPath(kind, pool)}
        columns={[
          { label: 'Name', render: (pool) => pool.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
          {
            label: 'Prefixes',
            render: (pool) =>
              pool.prefixes.map(({ prefix, mask }) => `${prefix} (/${mask || '64'} each)`).join(', ') || 'none',
            mono: true,
          },
          {
            label: 'For devices behind clients',
            render: (pool) => pool.delegates.map(({ prefix, length }) => `${prefix} (/${length || '?'} each)`).join(', '),
            mono: true,
          },
        ]}
        form={(pool, onClose) => (
          <EntryDrawer<Ipv6ClientPool>
            noun="IPv6 pool"
            area={name}
            namePlaceholder="clients6"
            checkName={poolNameError}
            entry={pool}
            blank={{ name: '', prefixes: [], delegates: [] }}
            rows={ipv6Pools}
            toOps={(before, after) => ipv6ClientPoolToOps(kind, before, after)}
            onClose={onClose}
          >
            {({ values, update, submitted }) => (
              <>
                <EntriesField
                  legend="Prefixes"
                  entryName="prefix"
                  entries={values.prefixes}
                  onChange={(prefixes) => update('prefixes', prefixes)}
                  blank={() => ({ prefix: '', mask: '' })}
                >
                  {(entry, change, isNew) => (
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                      <TextField
                        label="Prefix"
                        required={isNew}
                        locked={!isNew}
                        placeholder="2001:db8:50::/48"
                        value={entry.prefix}
                        onChange={(prefix) => change({ prefix })}
                        error={isNew && prefixesError(entry.prefix.trim(), values.prefixes, submitted)}
                      />
                      <TextField
                        label="Length for each client"
                        inputMode="numeric"
                        placeholder="64"
                        value={entry.mask}
                        onChange={(mask) => change({ mask })}
                        error={numberError(entry.mask, 48, 128)}
                      />
                    </SimpleGrid>
                  )}
                </EntriesField>
                <EntriesField
                  legend="Networks for the devices behind a client"
                  entryName="network"
                  entries={values.delegates}
                  onChange={(delegates) => update('delegates', delegates)}
                  blank={() => ({ prefix: '', length: '' })}
                  error={values.delegates.length > 0 && values.prefixes.length === 0 && 'VyOS also needs a prefix above.'}
                >
                  {(entry, change, isNew) => (
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                      <TextField
                        label="Hand out from"
                        required={isNew}
                        locked={!isNew}
                        placeholder="2001:db8:100::/40"
                        value={entry.prefix}
                        onChange={(prefix) => change({ prefix })}
                        error={isNew && prefixesError(entry.prefix.trim(), values.delegates, submitted)}
                        hint="Clients that are routers themselves can ask for a network of their own (DHCPv6 prefix delegation)."
                      />
                      <TextField
                        label="Length for each client"
                        required
                        inputMode="numeric"
                        placeholder="56"
                        value={entry.length}
                        onChange={(length) => change({ length })}
                        error={
                          (submitted && !entry.length.trim() && 'Enter a length.') || numberError(entry.length, 32, 64)
                        }
                      />
                    </SimpleGrid>
                  )}
                </EntriesField>
              </>
            )}
          </EntryDrawer>
        )}
      />
    </>
  )
}
