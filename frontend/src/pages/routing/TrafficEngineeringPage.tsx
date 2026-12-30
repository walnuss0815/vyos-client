import { Alert, Anchor, SimpleGrid, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CommitProblems from '../../components/CommitProblems'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, missingError } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareNames, compareNumbers } from '../../lib/sortable'
import {
  adminGroupToOps,
  blankTeInterface,
  freeBit,
  isAnnounced,
  isAnnouncedInVrf,
  parseAdminGroups,
  parseTeInterfaces,
  teInterfaceToOps,
  trafficEngineeringPath,
  trafficEngineeringProblems,
  type AdminGroup,
  type TeInterface,
} from '../../lib/trafficEngineeringForm'

const ospfLink = (
  <Anchor component={Link} to="/protocols/ospf" inherit>
    OSPF
  </Anchor>
)

const isisLink = (
  <Anchor component={Link} to="/protocols/more/isis" inherit>
    IS-IS
  </Anchor>
)

export default function TrafficEngineeringPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const interfaces = rows(parseTeInterfaces, ({ name }) => trafficEngineeringPath('interface', name))
  const groups = rows(parseAdminGroups, ({ name }) => trafficEngineeringPath('admin-group', name))
  const vrfs = useQueuedConfig('vrf')
  const { problems, announced } = node(
    (protocols) => ({ problems: trafficEngineeringProblems(protocols), announced: isAnnounced(protocols) }),
    trafficEngineeringPath(),
  )
  const { announcedInVrf } = vrfs.node((vrf) => ({ announcedInVrf: isAnnouncedInVrf(vrf) }), ['vrf'])

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the configuration of traffic engineering.">
      <Text size="sm" mb="md">
        Describes the links of this router: how much bandwidth they have and what they cost. {ospfLink} or {isisLink} tells
        all routers, and programs that choose paths through the network use it. The router itself neither limits nor
        reserves anything. Only for networks of providers, a home network doesn&apos;t need it.
      </Text>
      <CommitProblems problems={problems} />
      {!announced && vrfs.loaded && !announcedInVrf && keptEntries(interfaces).length > 0 && (
        <Alert color="yellow" py="xs" mb="md">
          Nobody hears about these links yet. Switch on the data for traffic engineering in the settings of {ospfLink}
          {' or '}
          {isisLink}, in the group “Traffic engineering and LDP (MPLS)”.
        </Alert>
      )}
      <EntryList
        title="Interfaces"
        help="After an interface is deleted here, the router can announce it with default values until it is restarted."
        area="Traffic engineering"
        noun="interface"
        rows={interfaces}
        path={(name) => trafficEngineeringPath('interface', name)}
        columns={[
          {
            label: 'Interface',
            render: ({ name }) => name,
            compare: (a, b) => compareNames(a.name, b.name),
            mono: true,
          },
          { label: 'Cost', render: ({ metric }) => metric },
          { label: 'Bandwidth', render: ({ maxBandwidth }) => maxBandwidth && `${maxBandwidth} Mbit/s` },
          {
            label: 'Can be reserved',
            render: ({ reservableBandwidth }) => reservableBandwidth && `${reservableBandwidth} Mbit/s`,
          },
          { label: 'Admin groups', render: ({ groups }) => groups.join(', ') },
        ]}
        form={(iface, onClose) => (
          <InterfaceForm
            iface={iface}
            interfaces={interfaces}
            groups={keptEntries(groups).map(({ name }) => name)}
            onClose={onClose}
          />
        )}
      />
      <EntryList
        title="Admin groups"
        help="Mark links with something in common, such as a slow line or a certain provider. Paths can then use or avoid them. All routers have to use the same bits."
        noun="admin group"
        rows={groups}
        path={(name) => trafficEngineeringPath('admin-group', name)}
        columns={[
          { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name) },
          {
            label: 'Bit',
            render: ({ bit }) => bit,
            compare: (a, b) => compareNumbers(Number(a.bit), Number(b.bit)),
          },
        ]}
        form={(group, onClose) => <GroupForm group={group} groups={groups} onClose={onClose} />}
      />
    </LoadState>
  )
}

interface InterfaceFormProps {
  iface?: TeInterface
  interfaces: Queued<TeInterface>[]
  groups: string[]
  onClose: () => void
}

function InterfaceForm({ iface, interfaces, groups, onClose }: InterfaceFormProps) {
  const interfaceNames = useInterfaceNames()
  return (
    <EntryDrawer
      noun="interface"
      area="Traffic engineering"
      entry={iface}
      blank={blankTeInterface()}
      rows={interfaces}
      toOps={teInterfaceToOps}
      nameLabel="Interface"
      namePlaceholder="eth1"
      nameSuggestions={interfaceNames}
      onClose={onClose}
    >
      {(form) => {
        const { values } = form
        const field = fieldOf(form)
        const number = (key: 'metric' | 'maxBandwidth' | 'reservableBandwidth') => ({
          inputMode: 'numeric' as const,
          ...field(key),
          error: numberError(values[key], 1, 4294967295),
        })
        const isOver = Number(values.reservableBandwidth) > Number(values.maxBandwidth || Infinity)
        return (
          <>
            <TextField
              label="Cost"
              placeholder="not announced"
              {...number('metric')}
              hint="Only for traffic engineering. OSPF and IS-IS choose their own routes by another cost."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Bandwidth (Mbit/s)"
                placeholder="automatic"
                {...number('maxBandwidth')}
                hint="Of the link. The router doesn't always know it and then announces 10 Mbit/s."
              />
              <TextField
                label="Can be reserved (Mbit/s)"
                placeholder="automatic"
                {...number('reservableBandwidth')}
                hint="How much of it paths can use. Enter it together with the bandwidth: otherwise 10 Mbit/s can remain here."
              />
            </SimpleGrid>
            {isOver && (
              <Alert color="yellow" py="xs">
                More can be reserved than the link has.
              </Alert>
            )}
            <ListField
              label="Admin groups"
              placeholder="none"
              suggestions={groups}
              {...field('groups')}
              check={(name) => missingError(name, groups, 'admin group')}
            />
          </>
        )
      }}
    </EntryDrawer>
  )
}

interface GroupFormProps {
  group?: AdminGroup
  groups: Queued<AdminGroup>[]
  onClose: () => void
}

function GroupForm({ group, groups, onClose }: GroupFormProps) {
  const others = keptEntries(groups).filter(({ name }) => name !== group?.name)
  return (
    <EntryDrawer
      noun="admin group"
      entry={group}
      blank={{ name: '', bit: freeBit(others) }}
      rows={groups}
      toOps={adminGroupToOps}
      namePlaceholder="SLOW"
      checkName={(name) => (/^[-a-zA-Z0-9]+$/.test(name) ? undefined : 'Use only letters, digits and -.')}
      onClose={onClose}
    >
      {(form) => {
        const { bit } = form.values
        const same = others.find((other) => bit.trim() && Number(other.bit) === Number(bit))
        return (
          <TextField
            label="Bit"
            required
            inputMode="numeric"
            {...fieldOf(form)('bit')}
            error={
              (form.submitted && !bit.trim() && 'Enter a number.') ||
              numberError(bit, 0, 31) ||
              (same && `${same.name} has it already.`)
            }
            hint="The routers only exchange this number from 0 to 31, not the name."
          />
        )
      }}
    </EntryDrawer>
  )
}
