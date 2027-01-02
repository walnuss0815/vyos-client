import { Anchor, Button, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { ipAddressError, newNameError } from '../../lib/fieldChecks'
import { neighborProxyPath, neighborProxyToOps, type NeighborProxy } from '../../lib/fixedArpForm'
import { keptEntries } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import RowAction from '../RowAction'
import Section from '../Section'
import TextField from '../TextField'

const columns: Column<NeighborProxy>[] = [
  {
    label: 'Address',
    render: ({ address }) => address,
    compare: (a, b) => compareNames(a.address, b.address),
    mono: true,
  },
  { label: 'Answers on', render: ({ interfaces }) => interfaces.join(', '), mono: true },
]

interface NeighborProxiesProps {
  proxies: Queued<NeighborProxy>[]
  /** Whether a device on the interface has the address itself. */
  isNeighbor: (address: string, iface: string) => boolean
}

/** The addresses that the router answers for in the name of other devices. */
export default function NeighborProxies({ proxies, isNeighbor }: NeighborProxiesProps) {
  const [form, setForm] = useState<{ proxy?: NeighborProxy }>()

  const kept = keptEntries(proxies)
  const ipv4 = kept.filter(({ address }) => !address.includes(':'))
  /** VyOS only clears the kernel's list with another IPv4 address, or without
   * any address. */
  const staysActive = (address: string) =>
    kept.length > 1 && ipv4.length === 1 && ipv4[0].address === address

  const addButton = <Button onClick={() => setForm({})}>Add address</Button>

  return (
    <Section title="Neighbor proxy" action={addButton}>
      <Text size="xs" c="dimmed" mb="xs">
        The router answers on an interface for a single address that is behind another one, such as a VPN client with an
        address of your LAN, or a server with a public address of the provider&apos;s network. It needs a route to the
        address through that other interface. For all addresses that are behind the router, switch on &quot;Answer ARP for other networks&quot; at the{' '}
        <Anchor component={Link} to="/interfaces/ethernet" inherit>
          interface
        </Anchor>{' '}
        instead, and for whole IPv6 networks use the{' '}
        <Anchor component={Link} to="/service/ndp-proxy" inherit>
          NDP proxy
        </Anchor>
        .
      </Text>
      <DataTable
        rows={proxies}
        rowKey={({ address }) => address}
        columns={columns}
        actions={(proxy) => {
          const target = `neighbor proxy ${proxy.address}`
          return (
            <>
              {proxy.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ proxy })} />
              )}
              <DeleteAction
                row={proxy}
                path={neighborProxyPath(proxy.address)}
                target={target}
                warning={
                  staysActive(proxy.address)
                    ? 'This is the last IPv4 address here. As long as there are IPv6 addresses, VyOS goes on answering for it until the router restarts or you add another IPv4 address.'
                    : undefined
                }
              />
            </>
          )
        }}
        empty="The router answers for no other addresses."
        emptyAction={addButton}
      />
      {form && (
        <ProxyForm proxy={form.proxy} proxies={proxies} isNeighbor={isNeighbor} onClose={() => setForm(undefined)} />
      )}
    </Section>
  )
}

interface ProxyFormProps extends NeighborProxiesProps {
  proxy?: NeighborProxy
  onClose: () => void
}

function ProxyForm({ proxy, proxies, isNeighbor, onClose }: ProxyFormProps) {
  const [values, setValues] = useState(proxy ?? { address: '', interfaces: [] })
  const interfaceNames = useInterfaceNames()

  const address = values.address.trim()
  const ops = neighborProxyToOps(proxy, values)
  const taken = values.interfaces.filter((iface) => isNeighbor(address, iface))

  return (
    <FormDrawer
      title={proxy ? `Edit neighbor proxy ${address}` : 'Add neighbor proxy'}
      dirty={ops.length > 0 || (!proxy && address !== '')}
      warning={
        taken.length > 0 &&
        `A device on ${taken.join(', ')} has the address ${address} itself. ${
          address.includes(':')
            ? 'If the router answers for it there, the device can lose its connection.'
            : 'The router then does not answer for it there, unless it has a route to it through another interface.'
        }`
      }
      onSubmit={() => queueChanges(ops, { kind: proxy ? 'changed' : 'new', text: `neighbor proxy ${address}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Address"
            required={!proxy}
            locked={!!proxy}
            data-autofocus={proxy ? undefined : true}
            placeholder="192.168.1.60"
            value={values.address}
            onChange={(address) => setValues((v) => ({ ...v, address }))}
            error={
              !proxy &&
              (address
                ? (newNameError(address, proxies.map((row) => ({ name: row.address, queued: row.queued }))) ??
                  ipAddressError(address))
                : submitted && 'Enter an address.')
            }
            hint="IPv4 or IPv6."
          />
          <ListField
            label="Answer on"
            required
            placeholder="eth1"
            suggestions={interfaceNames}
            value={values.interfaces}
            onChange={(interfaces) => setValues((v) => ({ ...v, interfaces }))}
            error={submitted && values.interfaces.length === 0 && 'Enter at least one interface.'}
            hint="Where others look for the address, not the interface that leads to it."
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
