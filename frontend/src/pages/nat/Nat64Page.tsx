import { Alert, Anchor, Badge, Button, Group } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction, AreaHelp } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import LoadState from '../../components/LoadState'
import Nat64RuleForm from '../../components/nat/Nat64RuleForm'
import { RenumberButton, RuleLockNotice } from '../../components/RenumberRules'
import RowAction from '../../components/RowAction'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useIsSince } from '../../hooks/useIsSince'
import { useNat64Rules } from '../../hooks/useNat64Rules'
import { useRuleLock } from '../../hooks/useRuleLock'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { keptEntries } from '../../lib/formFields'
import { isLockoutWarning, isSamePrefix, nat64RulePath, nat64Warnings, type Nat64Pool, type Nat64Rule } from '../../lib/nat64Form'
import { hasFailed, isFirstTry } from '../../lib/queryState'
import { renumberedRows } from '../../lib/ruleOrder'

const columns: Column<Nat64Rule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Prefix', render: (rule) => rule.prefix, mono: true },
  { label: 'Translated to', render: (rule) => rule.pools.map(summarizePool).join(', ') || 'address of the router' },
  { label: 'Mark', render: (rule) => rule.mark || 'any', mono: true },
]

function summarizePool({ address, port, tcp, udp, icmp, disabled }: Nat64Pool) {
  const protocols = [tcp && 'tcp', udp && 'udp', icmp && 'icmp'].filter(Boolean).join(' and ')
  return `${address} :${port}${protocols && ` for ${protocols}`}${disabled ? ' (disabled)' : ''}`
}

export default function Nat64Page() {
  const { rules: queuedRules, loaded, isError } = useNat64Rules()
  const lock = useRuleLock(['nat64', 'source', 'rule'])
  const { moved, locked } = lock
  const rules = moved ? renumberedRows(queuedRules) : queuedRules
  const acceptsSeveral = !useIsSince(2026, 11)
  const interfaces = useInterfaces()
  const ownAddresses = hasFailed(interfaces)
    ? undefined
    : (interfaces.data ?? []).flatMap(({ addresses }) => addresses.map(({ address }) => address))
  // Enabling a rule with a pool that takes the ports of this app is a lockout, as the form says.
  const enableWarning = (rule: Nat64Rule) =>
    nat64Warnings({ ...rule, disabled: false }, ownAddresses, false).find(isLockoutWarning)
  // See NATRuleList.
  const [form, setForm] = useState<{ rule?: Nat64Rule }>()

  const kept = keptEntries(rules)
  // There can only be one.
  const addButton = kept.length === 0 && (
    <Button disabled={locked} onClick={() => setForm({})}>
      Add rule
    </Button>
  )
  const active = kept.find((rule) => !rule.disabled)

  return (
    <>
      <AreaHelp text="Lets devices that only have IPv6 reach IPv4 servers." />
      <AreaAction>
        <Group gap="xs">
          <RenumberButton
            lock={lock}
            rules="NAT64 rules"
            warning={active && 'All connections through NAT64 end, because the router starts it again with the new number.'}
          />
          {addButton}
        </Group>
      </AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load NAT64 configuration.">
        <RuleLockNotice lock={lock} />
        {kept.length > 1 && (
          <Alert color="yellow" py="xs" mb="md">
            The router can only run one NAT64 rule, even if the others are disabled.{' '}
            {acceptsSeveral ? 'A second one does nothing.' : 'VyOS rejects a second one.'} Delete all but one.
          </Alert>
        )}
        {active && (
          <Alert color="yellow" py="xs" mb="md">
            The firewall doesn't filter what NAT64 translates: devices that send IPv6 traffic to the router can reach all
            IPv4 addresses that the router reaches, also in your other networks, and the router itself. Only rules in
            the{' '}
            <Anchor component={Link} to="/firewall/rulesets/ipv6/raw/prerouting" inherit>
              IPv6 raw ruleset prerouting
            </Anchor>{' '}
            can limit that, by a destination in the prefix {active.prefix}.
          </Alert>
        )}
        {active && <Dns64Note prefix={active.prefix} />}
        <DataTable
          rows={rules}
          rowKey={(rule) => rule.number}
          columns={columns}
          badges={(rule) => rule.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(rule) => {
            const target = `NAT64 rule ${rule.number}`
            const path = nat64RulePath(rule.number)
            return (
              <>
                {rule.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} disabled={locked} onClick={() => setForm({ rule })} />
                )}
                <DisableAction
                  row={rule}
                  path={path}
                  target={target}
                  enableWarning={enableWarning(rule)}
                  // The question needs the addresses of the router.
                  locked={locked || isFirstTry(interfaces)}
                />
                <DeleteAction row={rule} path={path} target={target} disabled={locked} />
              </>
            )
          }}
          empty="No NAT64 rule yet. Only devices without IPv4 need one."
          emptyAction={addButton}
        />
      </LoadState>

      {form && <Nat64RuleForm rule={form.rule} rules={rules} onClose={() => setForm(undefined)} />}
    </>
  )
}

/** Says what is missing for devices to find the addresses of NAT64. */
function Dns64Note({ prefix }: { prefix: string }) {
  const { dnsForwarding, loaded } = useServiceConfig()
  const { enabled, dns64Prefix } = dnsForwarding
  if (!loaded || (enabled && isSamePrefix(dns64Prefix, prefix))) return null

  const link = (
    <Anchor component={Link} to="/service/dns-forwarding/settings" inherit>
      DNS forwarding
    </Anchor>
  )
  return (
    <Alert color="yellow" py="xs" mb="md">
      {enabled && dns64Prefix ? (
        <>
          The prefixes don't match: names lead to addresses in {dns64Prefix}, but this rule translates {prefix}. Use the
          same prefix here and for DNS64 in {link}.
        </>
      ) : (
        <>
          DNS64 is off, so devices without IPv4 don't find IPv4 servers by name. Set the prefix {prefix} in {link},
          unless another DNS server does this.
        </>
      )}
    </Alert>
  )
}
