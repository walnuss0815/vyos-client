import { Button, Stack } from '@mantine/core'
import { useState } from 'react'
import { familyOf } from '../../lib/bgpForm'
import {
  bgpNetworkPath,
  bgpNetworksToOps,
  blankBgpNetwork,
  type BgpNetwork,
  type BgpNetworkOptions,
} from '../../lib/bgpNetworkForm'
import { newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import DataTable from '../DataTable'
import DeleteAction from '../DeleteAction'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import PolicyNameField from '../PolicyNameField'
import RowAction from '../RowAction'
import Section from '../Section'
import TextField from '../TextField'
import OptionGroup from './OptionGroup'

interface BgpNetworksSectionProps {
  root: string[]
  networks: Queued<BgpNetwork>[]
}

/** The networks that BGP announces. */
export default function BgpNetworksSection({ root, networks }: BgpNetworksSectionProps) {
  const [form, setForm] = useState<{ network?: BgpNetwork }>()

  return (
    <Section
      title="Networks"
      help="The networks that this router announces to its neighbors. Unless the settings of BGP require a route, also those that it has none to itself."
      action={<Button onClick={() => setForm({})}>Add networks</Button>}
    >
      <DataTable
        rows={networks}
        rowKey={(network) => network.prefix}
        columns={[
          { label: 'Prefix', render: (network) => network.prefix, mono: true },
          { label: 'Route map', render: (network) => network.routeMap, mono: true },
          { label: 'Options', render: describeOptions },
        ]}
        actions={(network) => {
          const target = `BGP network ${network.prefix}`
          return (
            <>
              {network.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ network })} />
              )}
              <DeleteAction row={network} path={bgpNetworkPath(root, network.prefix)} target={target} />
            </>
          )
        }}
        empty="No networks yet."
      />
      {form && <NetworkForm root={root} {...form} networks={networks} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

const describeOptions = ({ backdoor, pathLimit }: BgpNetwork) =>
  [backdoor && 'backdoor', pathLimit && `path limit ${pathLimit}`].filter(Boolean).join(', ')

interface NetworkFormProps extends BgpNetworksSectionProps {
  /** undefined = adding new ones. */
  network?: BgpNetwork
  onClose: () => void
}

function NetworkForm({ root, network, networks, onClose }: NetworkFormProps) {
  const [prefixes, setPrefixes] = useState(network ? [network.prefix] : [])
  const [values, setValues] = useState<BgpNetworkOptions>(network ?? blankBgpNetwork())
  const ops = bgpNetworksToOps(root, network, prefixes, values)
  const hasFamily = (isIpv6: boolean) => prefixes.some((prefix) => familyOf(prefix).isIpv6 === isIpv6)

  const field = <K extends keyof BgpNetworkOptions>(key: K) => ({
    value: values[key],
    onChange: (value: BgpNetworkOptions[K]) => setValues((v) => ({ ...v, [key]: value })),
  })

  const check = (prefix: string) =>
    prefixError(prefix, prefix.includes(':')) ??
    newNameError(
      prefix,
      networks.map((other) => ({ name: other.prefix, queued: other.queued })),
    )

  return (
    <FormDrawer
      title={network ? `Edit network ${network.prefix}` : 'Add networks'}
      dirty={ops.length > 0 || (!network && values.routeMap !== '')}
      onSubmit={() =>
        queueChanges(ops, { kind: network ? 'changed' : 'new', text: `BGP network ${prefixes.join(', ')}` })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {!network && (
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
          <PolicyNameField
            label="Route map"
            data-autofocus={network ? true : undefined}
            node="route-map"
            ifMissing="Until there is one, the network is not announced."
            {...field('routeMap')}
            hint="Changes what is announced with the network, such as communities."
          />
          {prefixes.length > 0 && (
            <OptionGroup legend="Rare options" values={values} keys={['backdoor', 'pathLimit']}>
              {hasFamily(false) && (
                <CheckField
                  label="Backdoor"
                  {...field('backdoor')}
                  hint="Doesn't announce an IPv4 network, but prefers the routes of other protocols to it over those from BGP."
                />
              )}
              {hasFamily(true) && (
                <TextField
                  label="Path limit"
                  inputMode="numeric"
                  placeholder="none"
                  {...field('pathLimit')}
                  error={numberError(values.pathLimit, 0, 255)}
                  hint="VyOS stores this for IPv6 networks, but its routing service doesn't get it, so it does nothing."
                />
              )}
            </OptionGroup>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}
