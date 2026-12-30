import { Alert, Anchor, Badge, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { Column } from '../../components/DataTable'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import { useFirewallConfig } from '../../hooks/useFirewallConfig'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { descriptionError } from '../../lib/fieldChecks'
import {
  blankFlowtable,
  flowtablePath,
  flowtableToOps,
  parseFlowtables,
  parseFlowtableUses,
  type Flowtable,
} from '../../lib/firewallFlowtables'
import { GLOBAL_OPTIONS_PATH } from '../../lib/firewallGlobalOptions'
import { firewallNameError } from '../../lib/firewallParse'
import { fieldOf, keptEntries } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'

export default function FlowtablesPage() {
  const { rows, after, loaded, isError } = useFirewallConfig()
  const { has } = useRouterOptions()
  const flowtables = rows(parseFlowtables, ({ name }) => flowtablePath(name))
  const uses = parseFlowtableUses(after)
  const usersOf = (name: string) => uses.filter((use) => use.flowtable === name)
  const isActive = (name: string) => usersOf(name).some((use) => !use.disabled)
  const describeUsers = (name: string) =>
    usersOf(name)
      .map(({ user, disabled }) => (disabled ? `${user} (disabled)` : user))
      .join(', ')
  const unused = keptEntries(flowtables).filter(({ name }) => !isActive(name))

  const columns: Column<Flowtable>[] = [
    { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
    { label: 'Interfaces', render: ({ interfaces }) => interfaces.join(', '), mono: true },
    { label: 'Offload', render: ({ offload }) => offload || 'software' },
    { label: 'Used by', render: ({ name }) => describeUsers(name) || 'nothing' },
    { label: 'Description', render: ({ description }) => description },
  ]

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
      <Text size="sm" mb="md">
        A flowtable forwards the packets of known connections right where they come in, past the rules and most of the
        router's work. It needs a rule with the action offload in the{' '}
        <RulesetLink family="ipv4">IPv4</RulesetLink> or <RulesetLink family="ipv6">IPv6</RulesetLink> ruleset forward
        {has([...GLOBAL_OPTIONS_PATH, 'state-policy', 'offload']) && (
          <>
            , or the setting for established connections in{' '}
            <Anchor component={Link} to="/firewall/global-options" inherit>
              Global Options
            </Anchor>
          </>
        )}
        , to send connections there.
      </Text>
      {unused.length > 0 && (
        <Alert color="yellow" py="xs" mb="md">
          {unused.map(({ name }) => name).join(', ')} {unused.length > 1 ? 'do' : 'does'} nothing yet, because no active
          rule offloads connections there.
        </Alert>
      )}
      <EntryList
        title="Flowtables"
        help="Rules only see the first packets of an offloaded connection. Their hits, logs, limits and changes, such as marks, don't include the rest, and a connection can go on after you add a rule that blocks it. QoS policies of interfaces still apply. Only TCP and UDP connections are offloaded."
        noun="flowtable"
        rows={flowtables}
        path={flowtablePath}
        columns={columns}
        badges={({ name, queued }) =>
          queued === 'deleted' && usersOf(name).length > 0 && <Badge color="red">Still in use</Badge>
        }
        warning={({ name }) =>
          describeUsers(name) &&
          `Still used by ${describeUsers(name)}. VyOS rejects the commit until nothing uses the flowtable.`
        }
        form={(flowtable, onClose) => (
          <FlowtableForm flowtable={flowtable} flowtables={flowtables} onClose={onClose} />
        )}
      />
    </LoadState>
  )
}

function RulesetLink({ family, children }: { family: string; children: string }) {
  return (
    <Anchor component={Link} to={`/firewall/rulesets/${family}/base/forward`} inherit>
      {children}
    </Anchor>
  )
}

interface FlowtableFormProps {
  flowtable?: Flowtable
  flowtables: Queued<Flowtable>[]
  onClose: () => void
}

function FlowtableForm({ flowtable, flowtables, onClose }: FlowtableFormProps) {
  const interfaceNames = useInterfaceNames()

  function usedElsewhere(name: string) {
    const other = keptEntries(flowtables).find(
      (other) => other.name !== flowtable?.name && other.interfaces.includes(name),
    )
    return other && `Already in the flowtable ${other.name}.`
  }

  return (
    <EntryDrawer
      noun="flowtable"
      entry={flowtable}
      blank={blankFlowtable}
      rows={flowtables}
      toOps={flowtableToOps}
      checkName={firewallNameError}
      namePlaceholder="FAST"
      onClose={onClose}
    >
      {(form) => {
        const field = fieldOf(form)
        return (
          <>
            <TextField
              label="Description"
              {...field('description')}
              error={descriptionError(form.values.description)}
            />
            <ListField
              label="Interfaces"
              required
              suggestions={interfaceNames}
              {...field('interfaces')}
              check={usedElsewhere}
              error={form.submitted && form.values.interfaces.length === 0 && 'Choose at least one interface.'}
              hint="All interfaces between which connections should be faster, such as WAN and LAN. If one is missing, only one direction is."
            />
            <SelectField
              label="Offload"
              options={['software', 'hardware']}
              labels={{ software: 'software: by the router', hardware: 'hardware: by the network card' }}
              empty="Default (software)"
              {...field('offload')}
              hint="software works with every interface. With hardware, the card forwards the packets on its own, so QoS policies don't apply either."
            />
            {form.values.offload === 'hardware' && (
              <Alert color="yellow" py="xs">
                Most network cards can't do this. VyOS then rejects the commit with "does not support hardware offload".
                For cards that can, first turn on "Let the card forward known connections" under Interfaces {'>'}{' '}
                Ethernet.
              </Alert>
            )}
          </>
        )
      }}
    </EntryDrawer>
  )
}
