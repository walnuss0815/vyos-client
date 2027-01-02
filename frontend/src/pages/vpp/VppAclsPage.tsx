import { Alert } from '@mantine/core'
import type { Column } from '../../components/DataTable'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import ListField from '../../components/ListField'
import SuggestField from '../../components/SuggestField'
import { IpRuleForm, MacRuleForm } from '../../components/vpp/AclRuleForms'
import AclSection from '../../components/vpp/AclSection'
import { useConnectionKnown } from '../../hooks/useConnectionKnown'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVpp, useVppInterfaceError } from '../../hooks/useVpp'
import { fieldOf, keptEntries, missingError } from '../../lib/formFields'
import { compareNames } from '../../lib/sortable'
import {
  aclPath,
  ipAclInterfaceToOps,
  ipRuleFormat,
  macAclInterfaceToOps,
  macRuleFormat,
  parseAcls,
  parseIpAclInterfaces,
  parseMacAclInterfaces,
  type IpAclInterface,
  type IpRule,
  type MacAclInterface,
  type MacRule,
} from '../../lib/vppAclForm'

const place = (prefix: string, port: string) => [prefix || 'any', port && `port ${port}`].filter(Boolean).join(' ')

const ipColumns: Column<IpRule>[] = [
  { label: 'Protocol', render: ({ protocol }) => protocol || 'all' },
  { label: 'Source', render: ({ sourcePrefix, sourcePort }) => place(sourcePrefix, sourcePort), mono: true },
  {
    label: 'Destination',
    render: ({ destinationPrefix, destinationPort }) => place(destinationPrefix, destinationPort),
    mono: true,
  },
  {
    label: 'TCP flags',
    render: ({ tcpFlags, tcpFlagsUnset }) => [...tcpFlags, ...tcpFlagsUnset.map((flag) => `!${flag}`)].join(' '),
    mono: true,
  },
]

const macColumns: Column<MacRule>[] = [
  { label: 'MAC address', render: ({ mac, mask }) => [mac || 'any', mask && `mask ${mask}`].filter(Boolean).join(' '), mono: true },
  { label: 'Source', render: ({ prefix }) => prefix || 'any', mono: true },
]

const nameColumn = <T extends { name: string }>(): Column<T> => ({
  label: 'Interface',
  render: ({ name }) => name,
  compare: (a, b) => compareNames(a.name, b.name),
  mono: true,
})

const ipInterfaceColumns: Column<IpAclInterface>[] = [
  nameColumn(),
  { label: 'Incoming', render: ({ input }) => input.join(', ') || 'everything', mono: true },
  { label: 'Outgoing', render: ({ output }) => output.join(', ') || 'everything', mono: true },
]

const macInterfaceColumns: Column<MacAclInterface>[] = [
  nameColumn(),
  { label: 'Incoming', render: ({ acl }) => acl, mono: true },
]

export default function VppAclsPage() {
  const { rows, names } = useVpp()
  const { connection } = useConnectionWarnings(useQueuedConfig('interfaces').data?.data)
  const notInVpp = useVppInterfaceError()
  const isConnectionKnown = useConnectionKnown()

  const ipInterfaces = rows(parseIpAclInterfaces, ({ name }) => aclPath('ip', 'interface', name))
  const macInterfaces = rows(parseMacAclInterfaces, ({ name }) => aclPath('mac', 'interface', name))
  const namesOf = (type: 'ip' | 'mac') =>
    keptEntries(
      rows(
        (vpp) => parseAcls(vpp, type),
        ({ name }) => aclPath(type, 'tag-name', name),
      ),
    ).map(({ name }) => name)
  const ipAcls = namesOf('ip')
  const macAcls = namesOf('mac')

  /** Shown in the drawer of the interface with the connection to this app. */
  const ownWarning = (name: string) => {
    // Without a known connection, any interface can be the one.
    const reason = connection(name) ?? (!isConnectionKnown && name ? 'You may be connected to this app through this interface.' : undefined)
    return (
      reason && (
        <Alert color="red" py="xs" title="You can lose access">
          {reason} An ACL drops everything that it doesn&apos;t permit, also connections to the router itself. Make sure
          that a rule permits yours, and use Safe apply.
        </Alert>
      )
    )
  }
  const nameProps = {
    nameLabel: 'Interface',
    namePlaceholder: 'eth1',
    nameSuggestions: names,
    checkName: notInVpp,
  }

  return (
    <>
      <AclSection
        type="ip"
        title="IP ACLs"
        help="The firewall for the traffic that VPP forwards, by address, protocol and port. An interface without an ACL lets everything pass."
        format={ipRuleFormat}
        columns={ipColumns}
        RuleForm={IpRuleForm}
        usersOf={(acl) =>
          keptEntries(ipInterfaces)
            .filter(({ input, output }) => [...input, ...output].includes(acl))
            .map(({ name }) => name)
        }
      />
      <EntryList
        title="Interfaces with IP ACLs"
        noun="interface"
        area="IP ACLs of"
        rows={ipInterfaces}
        path={(name) => aclPath('ip', 'interface', name)}
        columns={ipInterfaceColumns}
        warning={() => 'Without its ACLs, this interface lets everything pass.'}
        form={(entry, onClose) => (
          <EntryDrawer
            noun="interface"
            area="IP ACLs of"
            entry={entry}
            blank={{ name: '', input: [], output: [] } satisfies IpAclInterface}
            rows={ipInterfaces}
            {...nameProps}
            toOps={ipAclInterfaceToOps}
            onClose={onClose}
          >
            {(form) => {
              const { values, submitted } = form
              const field = fieldOf(form)
              const check = (acl: string) => missingError(acl, ipAcls, 'IP ACL')
              return (
                <>
                  {ownWarning(values.name.trim())}
                  <ListField
                    label="ACLs for incoming traffic"
                    placeholder="everything passes"
                    suggestions={ipAcls}
                    {...field('input')}
                    check={check}
                    error={submitted && values.input.length + values.output.length === 0 && 'Add an ACL for one direction.'}
                    hint="Checked in this order. The first rule that matches decides."
                  />
                  <ListField
                    label="ACLs for outgoing traffic"
                    placeholder="everything passes"
                    suggestions={ipAcls}
                    {...field('output')}
                    check={check}
                  />
                </>
              )
            }}
          </EntryDrawer>
        )}
      />

      <AclSection
        type="mac"
        title="MAC ACLs"
        help="They only let known devices in: which MAC address may use which IP addresses."
        format={macRuleFormat}
        columns={macColumns}
        RuleForm={MacRuleForm}
        usersOf={(acl) =>
          keptEntries(macInterfaces)
            .filter((iface) => iface.acl === acl)
            .map(({ name }) => name)
        }
      />
      <EntryList
        title="Interfaces with a MAC ACL"
        noun="interface"
        area="MAC ACL of"
        rows={macInterfaces}
        path={(name) => aclPath('mac', 'interface', name)}
        columns={macInterfaceColumns}
        warning={() => 'Without its ACL, this interface lets every device in.'}
        form={(entry, onClose) => (
          <EntryDrawer
            noun="interface"
            area="MAC ACL of"
            entry={entry}
            blank={{ name: '', acl: '' } satisfies MacAclInterface}
            rows={macInterfaces}
            {...nameProps}
            toOps={macAclInterfaceToOps}
            onClose={onClose}
          >
            {(form) => {
              const { values, submitted } = form
              return (
                <>
                  {ownWarning(values.name.trim())}
                  <SuggestField
                    label="ACL for incoming traffic"
                    required
                    suggestions={macAcls}
                    {...fieldOf(form)('acl')}
                    error={(submitted && !values.acl.trim() && 'Enter an ACL.') || missingError(values.acl.trim(), macAcls, 'MAC ACL')}
                  />
                </>
              )
            }}
          </EntryDrawer>
        )}
      />
    </>
  )
}
