import { SimpleGrid, Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError } from '../../lib/formFields'
import {
  isGroup,
  joinError,
  newPimInterface,
  PIM,
  pimInterfaceToOps,
  queryIntervalProblem,
  type PimInterface,
  type PimVersion,
} from '../../lib/pimForm'
import type { Queued } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryDrawer from '../EntryDrawer'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import BfdProfileField from '../routing/BfdProfileField'
import SelectField from '../SelectField'
import TextField from '../TextField'

const BELOW = ['label', 'input', 'description', 'error'] as const

interface PimInterfaceFormProps {
  version: PimVersion
  iface?: PimInterface
  interfaces: Queued<PimInterface>[]
  /** What else to do when PIM is switched on. */
  notice?: ReactNode
  onClose: () => void
}

export default function PimInterfaceForm({ version, iface, interfaces, notice, onClose }: PimInterfaceFormProps) {
  const existing = useInterfaceNames()
  const { name, ipv6, membership, membershipVersions } = PIM[version]
  const [older, newer] = membershipVersions

  return (
    <EntryDrawer
      noun="interface"
      area={name}
      entry={iface}
      blank={newPimInterface()}
      rows={interfaces}
      toOps={(before, after) => pimInterfaceToOps(version, before, after)}
      nameLabel="Interface"
      namePlaceholder="eth1"
      nameHint={`Needs an ${ipv6 ? 'IPv6' : 'IPv4'} address. Not one in a VRF: PIM of VyOS only runs outside of them.`}
      nameSuggestions={existing}
      checkName={(value) => (existing.length > 0 ? missingError(value, existing, 'interface') : undefined)}
      onClose={onClose}
    >
      {(form) => {
        const { values, update, submitted } = form
        const field = fieldOf(form)
        const number = (key: 'priority' | 'hello' | 'queryInterval' | 'responseTime' | 'lastQueries', from: number, to: number) => ({
          inputMode: 'numeric' as const,
          ...field(key),
          error: numberError(values[key], from, to),
        })
        const interval = number('queryInterval', 1, ipv6 ? 65535 : 1800)
        const intervalProblem = interval.error ? undefined : queryIntervalProblem(values)
        return (
          <>
            {notice}
            <CheckField
              label={`Devices here can ask for groups (${membership})`}
              {...field('membership')}
              hint="Without it, this network receives no multicast. It isn't needed where only senders or other routers are."
            />
            <CheckField
              label="No other routers here (passive)"
              {...field('passive')}
              hint="For networks with devices only: PIM messages are neither sent nor accepted, so no device can pretend to be a router."
            />
            <OptionalFieldset
              legend="Other routers"
              empty={
                !values.priority &&
                !values.hello &&
                !values.sourceAddress &&
                !values.bfd &&
                !values.noBootstrap &&
                !values.noUnicastBootstrap
              }
            >
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Priority"
                    placeholder="1"
                    {...number('priority', 1, 4294967295)}
                    hint="Of several routers in a network, the one with the highest priority takes care of its devices and senders. If it is the same, the highest address decides."
                  />
                  <TextField
                    label="Hello every (seconds)"
                    placeholder="30"
                    {...number('hello', 1, 180)}
                    hint="A neighbor is gone after three and a half times as long without a hello."
                  />
                  {!ipv6 && (
                    <TextField
                      label="Own address"
                      placeholder="automatic"
                      {...field('sourceAddress')}
                      error={ipAddressError(values.sourceAddress, 'IPv4')}
                      hint="For interfaces with several addresses: the one that PIM messages come from."
                    />
                  )}
                </SimpleGrid>
                {!ipv6 && (
                  <CheckField
                    label="Watch neighbors with BFD"
                    {...field('bfd')}
                    hint="Notices within a second when a neighbor is gone. It has to use BFD too."
                  />
                )}
                {values.bfd && <BfdProfileField {...field('bfdProfile')} />}
                <CheckField
                  label="Ignore announced rendezvous points"
                  {...field('noBootstrap')}
                  hint="Other routers can announce rendezvous points (bootstrap messages). With this, only those in the settings count here."
                />
                <CheckField
                  label="Ignore announcements sent only to this router"
                  {...field('noUnicastBootstrap')}
                  hint="Normally, bootstrap messages go to all routers of a network."
                />
              </Stack>
            </OptionalFieldset>
            {values.membership && (
              <>
                <EntriesField
                  legend="Always receive"
                  entryName="group"
                  entries={values.joins}
                  onChange={(joins) => update('joins', joins)}
                  blank={() => ({ group: '', sources: [] })}
                >
                  {(join, change, isNew) => (
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                      <TextField
                        label="Group"
                        locked={!isNew}
                        placeholder={ipv6 ? 'ff18::1' : '239.1.1.1'}
                        value={join.group}
                        onChange={(group) => change({ group })}
                        error={
                          joinError(values.joins, values.joins.indexOf(join), version) ??
                          (submitted && !join.group.trim() && 'Enter a group, or remove the entry.')
                        }
                        description={
                          join.group.trim() &&
                          !isGroup(join.group) &&
                          'This is not a multicast address, so the entry does nothing.'
                        }
                        inputWrapperOrder={[...BELOW]}
                        hint="Arrives in this network all the time, as if a device there had asked for it. For devices that can't ask."
                      />
                      <ListField
                        label="Only from"
                        placeholder="all senders"
                        value={join.sources}
                        onChange={(sources) => change({ sources })}
                        check={(source) => ipAddressError(source, ipv6 ? 'IPv6' : 'IPv4')}
                        hint="The addresses of the senders."
                      />
                    </SimpleGrid>
                  )}
                </EntriesField>
                <OptionalFieldset
                  legend={`${membership} options`}
                  empty={
                    !values.membershipVersion && !values.queryInterval && !values.responseTime && !values.lastQueries
                  }
                >
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <SelectField
                      label="Version"
                      options={membershipVersions}
                      empty={`Default (${newer})`}
                      {...field('membershipVersion')}
                      hint={`Choose ${older} only for old devices: they then can't ask for a certain sender.`}
                    />
                    <TextField
                      label="Ask devices every (seconds)"
                      placeholder="125"
                      {...interval}
                      // VyOS commits it for IPv6, but the routing service ignores it.
                      error={interval.error ?? (!ipv6 && intervalProblem)}
                      description={ipv6 && intervalProblem}
                      inputWrapperOrder={[...BELOW]}
                      hint="Which groups they still want."
                    />
                    {ipv6 ? (
                      <TextField
                        label="Questions before a group ends"
                        placeholder="2"
                        {...number('lastQueries', 1, 255)}
                        hint="When a device leaves a group, the router asks this many times whether another one still wants it."
                      />
                    ) : (
                      <TextField
                        label="Time to answer (tenths of a second)"
                        placeholder="100"
                        {...number('responseTime', 10, 250)}
                        hint="A longer time spreads the answers of many devices."
                      />
                    )}
                  </SimpleGrid>
                </OptionalFieldset>
              </>
            )}
          </>
        )
      }}
    </EntryDrawer>
  )
}
