import { SimpleGrid, Stack } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  groupRangeError,
  PIM,
  pimSettingsToOps,
  rpGroupsError,
  type Pim,
  type PimSettings as Settings,
  type PimVersion,
} from '../../lib/pimForm'
import type { QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import PolicyNameField from '../PolicyNameField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'

/** The rendezvous points and everything else that isn't of one interface. */
export default function PimSettings({ version, pim }: { version: PimVersion; pim: QueuedNode<Pim> }) {
  const { name, ipv6, allGroups, sourceSpecific } = PIM[version]

  return (
    <SettingsForm<Settings>
      target={name}
      saved={pim}
      committed={pim.committed}
      toOps={(before, after) => pimSettingsToOps(version, before, after)}
      long
    >
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        const points = values.rendezvousPoints
        const seconds = (key: 'joinPruneInterval' | 'keepAlive' | 'registerSuppress' | 'rpKeepAlive') => ({
          inputMode: 'numeric' as const,
          ...field(key),
          error: numberError(values[key], 1, 65535),
        })
        return (
          <Stack gap="sm">
            <EntriesField
              legend="Rendezvous points"
              entryName="rendezvous point"
              entries={points}
              onChange={(entries) => update('rendezvousPoints', entries)}
              blank={() => ({ address: '', groups: points.length === 0 ? [allGroups] : [], prefixList: '' })}
            >
              {(point, change, isNew) => {
                const index = points.indexOf(point)
                const address = point.address.trim()
                return (
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <TextField
                      label="Address"
                      required={isNew}
                      locked={!isNew}
                      placeholder={ipv6 ? '2001:db8::1' : '192.0.2.1'}
                      value={point.address}
                      onChange={(address) => change({ address })}
                      error={
                        address
                          ? points.findIndex((other) => other.address.trim() === address) !== index
                            ? 'Already in the list. Enter another one.'
                            : ipAddressError(address, ipv6 ? 'IPv6' : 'IPv4')
                          : submitted && 'Enter an address.'
                      }
                      hint="Of this router or another one. Not one behind NAT."
                    />
                    <ListField
                      label="For the groups"
                      required
                      placeholder={allGroups}
                      value={point.groups}
                      onChange={(groups) => change({ groups })}
                      check={(group) => groupRangeError(group, version)}
                      error={(submitted || point.groups.length > 0) && rpGroupsError(points, index)}
                      hint={`${allGroups} stands for all. If several fit, the smallest range counts.`}
                    />
                    {ipv6 && (
                      <PolicyNameField
                        node="prefix-list6"
                        label="Prefix list with groups"
                        value={point.prefixList}
                        onChange={(prefixList) => change({ prefixList })}
                        ifMissing="It then stands for no group."
                        hint="Better leave this empty. VyOS wants the groups above too, and then uses either them or the list: each commit that changes a routing protocol swaps them."
                      />
                    )}
                  </SimpleGrid>
                )
              }}
            </EntriesField>
            {!ipv6 && (
              <OptionalFieldset legend="Filters" empty={!values.ssmList && !values.registerList}>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <PolicyNameField
                    node="prefix-list"
                    label="Groups with a certain sender"
                    placeholder={sourceSpecific}
                    {...field('ssmList')}
                    ifMissing="No group is source-specific then."
                    hint="A prefix list with the groups for which devices always name the sender (source-specific multicast). They need no rendezvous point. The list replaces the usual range."
                  />
                  <PolicyNameField
                    node="prefix-list"
                    label="Senders allowed here"
                    placeholder="all"
                    {...field('registerList')}
                    ifMissing="No sender is accepted then."
                    hint="A prefix list with the addresses of senders. Only used if this router is the rendezvous point."
                  />
                </SimpleGrid>
              </OptionalFieldset>
            )}
            <OptionalFieldset
              legend="Timers"
              empty={!values.joinPruneInterval && !values.keepAlive && !values.registerSuppress && !values.rpKeepAlive}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Repeat requests every (seconds)"
                  placeholder="60"
                  {...seconds('joinPruneInterval')}
                  hint="How often the router tells its neighbors which groups it wants."
                />
                <TextField
                  label="Forget a silent sender after (seconds)"
                  placeholder="210"
                  {...seconds('keepAlive')}
                />
                <TextField
                  label="Pause registration for (seconds)"
                  placeholder="60"
                  {...seconds('registerSuppress')}
                  description={
                    values.registerSuppress.trim() &&
                    Number(values.registerSuppress) <= 10 &&
                    'The routing service only accepts more than 10.'
                  }
                  inputWrapperOrder={['label', 'input', 'description', 'error']}
                  hint="A router reports its senders to the rendezvous point. This is how long it waits after the rendezvous point has said that it needs no more reports."
                />
                {points.length > 0 && (
                  <TextField
                    label="As rendezvous point, forget after (seconds)"
                    placeholder="185"
                    {...seconds('rpKeepAlive')}
                    hint="How long a rendezvous point remembers a sender without a new report."
                  />
                )}
              </SimpleGrid>
            </OptionalFieldset>
            {!ipv6 && (
              <OptionalFieldset legend="Paths" empty={!values.ecmp && !values.stayOnSharedTree}>
                <Stack gap="xs">
                  <CheckField
                    label="Spread groups over equal paths (ECMP)"
                    {...field('ecmp')}
                    hint="If several routes to a sender are equally good. Otherwise all groups take the same one."
                  />
                  {values.ecmp && (
                    <CheckField
                      label="Also move running streams when a path comes or goes"
                      {...field('ecmpRebalance')}
                      hint="Spreads them evenly again, with a short interruption. If you switch off both options at once, the first one stays on until the next commit that changes a routing protocol."
                    />
                  )}
                  <CheckField
                    label="Always send through the rendezvous point"
                    {...field('stayOnSharedTree')}
                    hint="Otherwise the router asks for the direct way to a sender as soon as its first packet arrives."
                  />
                  {values.stayOnSharedTree && (
                    <PolicyNameField
                      node="prefix-list"
                      label="Only for the groups in"
                      placeholder="all groups"
                      {...field('sharedTreeList')}
                      ifMissing="It then applies to no group."
                      hint="A prefix list with groups."
                    />
                  )}
                </Stack>
              </OptionalFieldset>
            )}
            <OptionalFieldset
              legend="More options"
              empty={!values.packets && !values.groupWarning && !values.noIpv6Addresses}
            >
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Packets to handle at once"
                    inputMode="numeric"
                    placeholder="3"
                    {...field('packets')}
                    error={numberError(values.packets, 1, 255)}
                    hint="Before the router does something else. More only helps with very many groups."
                  />
                  {!ipv6 && (
                    <TextField
                      label="Warn from this many groups"
                      inputMode="numeric"
                      placeholder="never"
                      {...field('groupWarning')}
                      error={numberError(values.groupWarning, 1, 65535)}
                      hint="Writes a warning to the log when devices ask for more groups with IGMP."
                    />
                  )}
                </SimpleGrid>
                {!ipv6 && (
                  <CheckField
                    label="Don't tell neighbors the IPv6 addresses"
                    {...field('noIpv6Addresses')}
                    hint="For other routers that can't handle IPv6 addresses in PIM messages for IPv4."
                  />
                )}
              </Stack>
            </OptionalFieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
