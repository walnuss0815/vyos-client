import { SimpleGrid } from '@mantine/core'
import { useVpp, useVppInterfaceError } from '../../hooks/useVpp'
import { descriptionError, ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import {
  blankExclusion,
  exclusionToOps,
  portWithProtocolError,
  sideError,
  wholeInterfaceError,
  type NatExclusion,
  type NatSides,
  type NatTimeouts,
} from '../../lib/vppNatForm'
import type { Column } from '../DataTable'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'
import ListField from '../ListField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import { OptionGroup } from '../system/OptionGroup'
import TextField from '../TextField'
import { nextNumber, numberColumn, PROTOCOLS, ruleNumberProps, withPort } from './natRows'

/** Any form that has these fields. `update` is a method, so that one with more
 * fields fits. */
interface FormWith<V> {
  values: V
  update<K extends keyof V>(key: K, value: V[K]): void
  submitted: boolean
}

interface SidesProps {
  form: FormWith<NatSides>
  /** Whether an interface can only be on one side. */
  exclusive: boolean
  hints: Record<keyof NatSides, string>
}

/** The two sides of a NAT. */
export function NatSidesFields({ form, exclusive, hints }: SidesProps) {
  const { names } = useVpp()
  const check = useVppInterfaceError()
  const field = fieldOf(form)
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      {(['inside', 'outside'] as const).map((side) => (
        <ListField
          key={side}
          label={side === 'inside' ? 'Inside interfaces' : 'Outside interfaces'}
          required
          placeholder={side === 'inside' ? 'eth1' : 'eth2'}
          suggestions={names}
          {...field(side)}
          check={check}
          error={sideError(side, form.values, form.submitted, exclusive)}
          hint={hints[side]}
        />
      ))}
    </SimpleGrid>
  )
}

/** How long a quiet connection keeps its translation. */
export function NatTimeoutFields({ form }: { form: FormWith<NatTimeouts> }) {
  const { values } = form
  const field = fieldOf(form)
  const time = (label: string, key: keyof NatTimeouts, usual: string, hint?: string) => (
    <TextField
      label={label}
      inputMode="numeric"
      placeholder={usual}
      {...field(key)}
      error={numberError(values[key], 1, 4_294_967_295)}
      hint={hint}
    />
  )
  return (
    <OptionGroup
      legend="Forget quiet connections after (seconds)"
      values={[values.timeoutTcp, values.timeoutTcpOpening, values.timeoutUdp, values.timeoutIcmp]}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        {time('TCP', 'timeoutTcp', '7440')}
        {time('TCP while it opens or closes', 'timeoutTcpOpening', '240')}
        {time('UDP', 'timeoutUdp', '300')}
        {time('ICMP', 'timeoutIcmp', '60', 'Such as ping.')}
      </SimpleGrid>
    </OptionGroup>
  )
}

interface ExclusionListProps {
  area: 'NAT44' | 'CGNAT'
  rows: Queued<NatExclusion>[]
  /** The path of the list of exclusions. */
  path: string[]
  /** Whether a whole interface can be excluded too. */
  withInterface?: boolean
  /** What stops working without the exclusion. */
  warning?: (row: NatExclusion) => string | undefined
  /** See EntryList. */
  loading?: boolean
}

/** What a NAT leaves alone. */
export function ExclusionList({ area, rows, path, withInterface, warning, loading }: ExclusionListProps) {
  const { cards, names } = useVpp()
  const columns: Column<NatExclusion>[] = [
    numberColumn(),
    {
      label: 'Not translated',
      render: ({ localAddress, externalInterface, localPort }) => withPort(localAddress || externalInterface, localPort),
      mono: true,
    },
    { label: 'Protocol', render: ({ protocol }) => protocol || 'all' },
    { label: 'Description', render: ({ description }) => description },
  ]

  return (
    <EntryList
      title="Exclusions"
      help={
        withInterface
          ? 'Addresses that keep their own, and services of the router that have to stay reachable from outside.'
          : 'Addresses inside that are not translated.'
      }
      noun="exclusion"
      area={area}
      rows={rows}
      path={(name) => [...path, name]}
      columns={columns}
      warning={warning}
      loading={loading}
      form={(entry, onClose) => (
        <EntryDrawer
          noun="exclusion"
          area={area}
          entry={entry}
          blank={blankExclusion(nextNumber(rows))}
          {...ruleNumberProps(rows)}
          toOps={exclusionToOps(path)}
          onClose={onClose}
        >
          {(form) => {
            const { values, submitted } = form
            const field = fieldOf(form)
            const [address, iface] = [values.localAddress.trim(), values.externalInterface.trim()]
            const nothing = submitted && !address && !iface

            return (
              <>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label={withInterface ? 'Address' : 'Inside address'}
                    required={!withInterface}
                    placeholder="192.168.1.10"
                    {...field('localAddress')}
                    error={
                      ipAddressError(address, 'IPv4') ??
                      (nothing && (withInterface ? 'Enter an address or an interface.' : 'Enter an address.'))
                    }
                  />
                  {withInterface && (
                    <SuggestField
                      label="Or the address of interface"
                      placeholder="none"
                      suggestions={names.filter((name) => !wholeInterfaceError(name))}
                      {...field('externalInterface')}
                      error={
                        iface &&
                        (address
                          ? 'Enter either an address or an interface.'
                          : (wholeInterfaceError(iface) ??
                            (!cards.includes(iface) && !names.includes(iface) && `${iface} doesn't belong to VPP.`)))
                      }
                      hint="For services of the router itself, such as this app: an outside interface, with their protocol and port."
                    />
                  )}
                  <SelectField label="Protocol" {...PROTOCOLS} {...field('protocol')} />
                  <TextField
                    label="Port"
                    inputMode="numeric"
                    placeholder="all"
                    {...field('localPort')}
                    error={(submitted || values.localPort) && portWithProtocolError(values.localPort, values.protocol)}
                    hint="Together with a protocol."
                  />
                </SimpleGrid>
                <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
              </>
            )
          }}
        </EntryDrawer>
      )}
    />
  )
}
