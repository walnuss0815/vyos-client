import { Alert, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { inVrf } from '../../lib/bgpForm'
import {
  bgpNetworkPath,
  bgpNetworksToOps,
  blankBgpNetwork,
  describePrefix,
  KIND_LABELS,
  kindsIn,
  networkOptions,
  routeTargetError,
  type BgpNetwork,
  type BgpNetworkKind,
  type BgpNetworkOptions,
} from '../../lib/bgpNetworkForm'
import { newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { isSince } from '../../lib/vyosVersion'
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
import NetworkKindField from './NetworkKindField'
import OptionGroup from './OptionGroup'

interface BgpNetworksSectionProps {
  root: string[]
  networks: Queued<BgpNetwork>[]
}

/** The networks that BGP announces. */
export default function BgpNetworksSection({ root, networks }: BgpNetworksSectionProps) {
  const [form, setForm] = useState<{ network?: BgpNetwork }>()

  const addButton = <Button onClick={() => setForm({})}>Add networks</Button>

  return (
    <Section
      title="Networks"
      help="The networks that this router announces to its neighbors. Unless the settings of BGP require a route, also those that it has none to itself."
      action={addButton}
    >
      {networks.some(({ kind }) => kind === 'vpn') && <VpnNetworkTrap />}
      <DataTable
        rows={networks}
        rowKey={describePrefix}
        columns={[
          { label: 'Prefix', render: (network) => network.prefix, mono: true },
          ...(networks.some(({ kind }) => kind !== 'unicast')
            ? [{ label: 'Kind', render: ({ kind }: BgpNetwork) => KIND_LABELS[kind] }]
            : []),
          { label: 'Route map', render: (network) => network.routeMap, mono: true },
          { label: 'Options', render: describeOptions },
        ]}
        actions={(network) => {
          const target = `BGP network ${describePrefix(network)}${inVrf(root)}`
          return (
            <>
              {network.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ network })} />
              )}
              <DeleteAction row={network} path={bgpNetworkPath(root, network)} target={target} />
            </>
          )
        }}
        empty="No networks yet."
        emptyAction={addButton}
      />
      {form && <NetworkForm root={root} {...form} networks={networks} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

/** Before 2026.11, FRR can't delete these networks. If another script than that of
 * BGP gets the error, VyOS forgets the network, but tries again with every commit. */
function VpnNetworkTrap() {
  const { data } = useSystemInfo()
  if (!data || isSince(data.version, 2026, 11)) return null
  return (
    <Alert color="yellow" py="xs" mb="md" title="A network for VPNs can block later commits">
      On this version of VyOS, a commit that changes or deletes such a network fails. If it changes something else too, later
      commits can fail as well, until you add the network again as it was. To get rid of it, remove all of BGP, commit
      and save, restart the router, and then set up BGP again without it.
    </Alert>
  )
}

const describeOptions = ({ backdoor, pathLimit, rd, label }: BgpNetwork) =>
  [
    backdoor && 'backdoor',
    pathLimit && `path limit ${pathLimit}`,
    rd && `route distinguisher ${rd}`,
    label && `label ${label}`,
  ]
    .filter(Boolean)
    .join(', ')

interface NetworkFormProps extends BgpNetworksSectionProps {
  /** undefined = adding new ones. */
  network?: BgpNetwork
  onClose: () => void
}

function NetworkForm({ root, network, networks, onClose }: NetworkFormProps) {
  const [prefixes, setPrefixes] = useState(network ? [network.prefix] : [])
  const [kind, setKind] = useState<BgpNetworkKind>(network?.kind ?? 'unicast')
  const [values, setValues] = useState<BgpNetworkOptions>(network ?? blankBgpNetwork())
  const ops = bgpNetworksToOps(root, network, kind, prefixes, values)
  const has = (option: keyof ReturnType<typeof networkOptions>) =>
    prefixes.some((prefix) => networkOptions(kind, prefix)[option])

  const field = <K extends keyof BgpNetworkOptions>(key: K) => ({
    value: values[key],
    onChange: (value: BgpNetworkOptions[K]) => setValues((v) => ({ ...v, [key]: value })),
  })

  const check = (prefix: string) =>
    prefixError(prefix, prefix.includes(':')) ??
    newNameError(
      prefix,
      networks
        .filter((other) => other.kind === kind)
        .map((other) => ({ name: other.prefix, queued: other.queued })),
    )

  const missing = (submitted: boolean, value: string, text: string) => (submitted && !value.trim() ? text : undefined)

  return (
    <FormDrawer
      title={(network ? `Edit network ${describePrefix(network)}` : 'Add networks') + inVrf(root)}
      dirty={ops.length > 0 || (!network && (values.routeMap !== '' || kind !== 'unicast'))}
      onSubmit={() =>
        queueChanges(ops, {
          kind: network ? 'changed' : 'new',
          text: `BGP network ${prefixes.map((prefix) => describePrefix({ prefix, kind })).join(', ')}${inVrf(root)}`,
        })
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
          {kind !== 'vpn' && (
            <PolicyNameField
              label="Route map"
              data-autofocus={network ? true : undefined}
              node="route-map"
              ifMissing="Until there is one, the network is not announced."
              {...field('routeMap')}
              hint="Changes what is announced with the network, such as communities."
            />
          )}
          {(has('backdoor') || has('pathLimit')) && (
            <OptionGroup legend="Rare options" values={values} keys={['backdoor', 'pathLimit']}>
              {has('backdoor') && (
                <CheckField
                  label="Backdoor"
                  {...field('backdoor')}
                  hint="Doesn't announce an IPv4 network, but prefers the routes of other protocols to it over those from BGP."
                />
              )}
              {has('pathLimit') && (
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
          <NetworkKindField value={kind} onChange={network ? undefined : setKind} kinds={kindsIn(root)}>
            {kind === 'vpn' && (
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" mt="xs">
                <TextField
                  label="Route distinguisher"
                  required
                  placeholder="64512:100"
                  {...field('rd')}
                  error={missing(submitted, values.rd, 'Enter a value like 64512:100.') ?? routeTargetError(values.rd, false)}
                  hint="Keeps the same networks of different customers apart."
                />
                <TextField
                  label="MPLS label"
                  required
                  inputMode="numeric"
                  placeholder="100"
                  {...field('label')}
                  error={missing(submitted, values.label, 'Enter a label.') ?? numberError(values.label, 0, 1048575)}
                />
              </SimpleGrid>
            )}
          </NetworkKindField>
        </Stack>
      )}
    </FormDrawer>
  )
}
