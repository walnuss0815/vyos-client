import { Button } from '@mantine/core'
import { useState } from 'react'
import { bgpNetworkPath, type BgpNetwork } from '../../lib/bgpForm'
import { prefixError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import DataTable from '../DataTable'
import DeleteAction from '../DeleteAction'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import Section from '../Section'

/** The networks that BGP announces. */
export default function BgpNetworksSection({ networks }: { networks: Queued<BgpNetwork>[] }) {
  const [adding, setAdding] = useState(false)

  return (
    <Section
      title="Networks"
      help="The networks that this router announces to its neighbors, even if it has no route to them itself."
      action={<Button onClick={() => setAdding(true)}>Add networks</Button>}
    >
      <DataTable
        rows={networks}
        rowKey={(network) => network.prefix}
        columns={[{ label: 'Prefix', render: (network) => network.prefix, mono: true }]}
        actions={(network) => (
          <DeleteAction
            row={network}
            path={bgpNetworkPath(network.prefix)}
            target={`BGP network ${network.prefix}`}
          />
        )}
        empty="No networks yet."
      />
      {adding && <NetworksForm networks={networks} onClose={() => setAdding(false)} />}
    </Section>
  )
}

function NetworksForm({ networks, onClose }: { networks: Queued<BgpNetwork>[]; onClose: () => void }) {
  const [prefixes, setPrefixes] = useState<string[]>([])

  function check(prefix: string) {
    const existing = networks.find((network) => network.prefix === prefix)
    if (existing) return existing.queued === 'deleted' ? 'Commit its deletion first.' : 'Already in the list.'
    return prefixError(prefix, prefix.includes(':'))
  }

  return (
    <FormDrawer
      title="Add networks"
      dirty={prefixes.length > 0}
      onSubmit={() =>
        queueChanges(
          prefixes.map((prefix) => ({ op: 'set', path: bgpNetworkPath(prefix) })),
          { kind: 'new', text: `BGP network ${prefixes.join(', ')}` },
        )
      }
      onClose={onClose}
    >
      {(submitted) => (
        <ListField
          label="Prefixes"
          required
          data-autofocus
          placeholder="198.51.100.0/24, 2001:db8::/32"
          value={prefixes}
          onChange={setPrefixes}
          check={check}
          error={submitted && prefixes.length === 0 && 'Enter at least one prefix.'}
        />
      )}
    </FormDrawer>
  )
}
