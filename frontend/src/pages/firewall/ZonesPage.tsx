import { Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import ZoneForm from '../../components/firewall/ZoneForm'
import ZoneMatrix from '../../components/firewall/ZoneMatrix'
import { useFirewallConfig } from '../../hooks/useFirewallConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { zonePath } from '../../lib/firewallParse'
import type { FirewallZone } from '../../lib/firewallTypes'
import { zoneDeleteWarning } from '../../lib/firewallZoneForm'
import { compareStrings } from '../../lib/sortable'

const columns: Column<FirewallZone>[] = [
  { label: 'Name', render: (zone) => zone.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Interfaces',
    render: (zone) =>
      zone.localZone ? 'the router itself' : [...zone.interfaces, ...zone.vrfs.map((vrf) => `VRF ${vrf}`)].join(', '),
    mono: true,
  },
  {
    label: 'Default',
    render: ({ defaultRulesets: { name, ipv6Name }, defaultAction, defaultLog }) => {
      const action = `${defaultAction || 'drop'}${defaultLog ? ', logged' : ''}`
      return name || ipv6Name ? `IPv4: ${name || action}, IPv6: ${ipv6Name || action}` : action
    },
  },
  { label: 'Description', render: (zone) => zone.description },
]

export default function ZonesPage() {
  const { has } = useRouterOptions()
  const { zones, rulesets, loaded, isError } = useFirewallConfig()
  const [form, setForm] = useState<{ zone?: FirewallZone }>()

  const addButton = <Button onClick={() => setForm({})}>Add zone</Button>
  const remaining = zones.filter((zone) => zone.queued !== 'deleted')

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
        <div className="mb-6">
          <DataTable
            rows={zones}
            rowKey={(zone) => zone.name}
            columns={columns}
            badges={(zone) => zone.localZone && <Badge>Local zone</Badge>}
            actions={(zone) => {
              const target = `zone ${zone.name}`
              return (
                <>
                  {zone.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ zone })} />}
                  <DeleteAction
                    row={zone}
                    path={zonePath(zone.name)}
                    target={target}
                    warning={zoneDeleteWarning(zone, remaining)}
                    warnNew
                  />
                </>
              )
            }}
            empty="No zones yet."
            emptyAction={addButton}
          />
        </div>
        {remaining.length > 0 && (
          <Section
            title="Traffic between zones"
            help={`Each row is where traffic comes from, each column where it goes. Without a ruleset of its own, the default of the target zone applies.${
              has(zonePath('*', 'default-firewall')) ? ' A default ruleset in the zone saves you one for each pair of zones.' : ''
            } Traffic within a zone is accepted, unless the zone filters it.`}
          >
            <ZoneMatrix zones={zones} rulesets={rulesets} />
          </Section>
        )}
      </LoadState>

      {form && <ZoneForm zone={form.zone} zones={zones} onClose={() => setForm(undefined)} />}
    </>
  )
}
