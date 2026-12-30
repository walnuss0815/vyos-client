import { Badge, Button, Fieldset, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import OptionGroup from '../../components/bgp/OptionGroup'
import CommitProblems from '../../components/CommitProblems'
import DataTable from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntryCards from '../../components/EntryCards'
import EntryDrawer from '../../components/EntryDrawer'
import {
  LogChangesField,
  LspTimerFields,
  OverloadField,
  PurgeOriginatorField,
} from '../../components/isis/IsisCommonFields'
import { ISIS_INTERFACE_COLUMNS } from '../../components/isis/interfaceColumns'
import IsisInterfaceForm from '../../components/isis/IsisInterfaceForm'
import IsisNeighbors from '../../components/isis/IsisNeighbors'
import IsisPasswordFields from '../../components/isis/IsisPasswordFields'
import { DOMAIN_MD5_HINT } from '../../components/isis/IsisSettings'
import IsisStartForm from '../../components/isis/IsisStartForm'
import NetField from '../../components/isis/NetField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { fieldOps } from '../../lib/configOps'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries } from '../../lib/formFields'
import { ISIS_TIMERS, isisLossWarning } from '../../lib/isisForm'
import {
  blankOpenfabricDomain,
  domainNameError,
  openfabricDomainToOps,
  openfabricInterfacePath,
  openfabricPath,
  parseOpenfabric,
  parseOpenfabricDomains,
  parseOpenfabricInterfaces,
  type OpenfabricDomain,
  type OpenfabricInterface,
} from '../../lib/openfabricForm'
import type { Queued } from '../../lib/queuedRows'

/** The routing service always treats the loopback interface so. */
const isPassive = ({ name, passive }: OpenfabricInterface) => passive || name === 'lo'

export default function OpenfabricPage() {
  // Not only OpenFabric: VyOS answers for an empty node as if there was none.
  const { rows, node, data, loaded, isError } = useQueuedConfig('protocols')
  const [form, setForm] = useState<{ domain?: Queued<OpenfabricDomain> }>()
  const [ifaceForm, setIfaceForm] = useState<{ domain: string; iface?: Queued<OpenfabricInterface> }>()

  const openfabric = node(parseOpenfabric, openfabricPath())
  const domains = rows(parseOpenfabricDomains, ({ name }) => openfabricPath('domain', name))
  const interfaces = rows(parseOpenfabricInterfaces, ({ domain, name }) => openfabricInterfacePath(domain, name))
  const interfacesOf = (domain: string) => interfaces.filter((iface) => iface.domain === domain)

  const empty = keptEntries(domains).filter(({ name }) => keptEntries(interfacesOf(name)).length === 0)
  const problems = [
    !openfabric.net && 'Enter the NET in the settings.',
    keptEntries(domains).length === 0 && 'OpenFabric needs at least one domain.',
    ...empty.map(({ name }) => `Domain ${name} needs at least one interface.`),
  ].filter((problem) => problem !== false)

  /** Moving an interface in one commit makes the routing service of OpenFabric
   * crash. */
  function movedError(name: string, domain: string) {
    const other = interfaces.find((iface) => iface.name === name && iface.domain !== domain)
    if (!other) return
    return other.queued === 'deleted'
      ? `Commit that ${name} is no longer in domain ${other.domain} first.`
      : `${name} is in domain ${other.domain} already.`
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the OpenFabric configuration.">
      <Text size="sm" mb="md">
        A variant of IS-IS for data centres, where each switch at the racks (leaf) is connected to all central ones
        (spine). A home network doesn&apos;t need it.
      </Text>
      {openfabric.enabled && <CommitProblems problems={problems} />}
      <ServiceSwitch
        name="OpenFabric"
        path={openfabricPath()}
        service={openfabric}
        start={(onClose) => (
          <IsisStartForm
            target="OpenFabric"
            hasDomain
            toOps={(start) => {
              const iface = openfabricInterfacePath(start.domain.trim(), start.interface.trim())
              return [
                { op: 'set', path: openfabricPath('net'), value: start.net.trim() },
                { op: 'set', path: [...iface, 'address-family', 'ipv4'] },
                { op: 'set', path: [...iface, 'address-family', 'ipv6'] },
              ]
            }}
            onClose={onClose}
          />
        )}
        warning={isisLossWarning('other OpenFabric routers')}
      >
        <div>
          {openfabric.committed.enabled && <IsisNeighbors protocol="openfabric" name="OpenFabric" />}
          <Section
            title="Domains"
            help="Usually one is enough. Each has its own interfaces, and exchanges nothing with the others. OpenFabric speaks directly over Ethernet, not over IP, so it needs no rule in the firewall."
            action={<Button onClick={() => setForm({})}>Add domain</Button>}
          >
            <EntryCards
              entries={domains}
              name={({ name }) => name}
              kind="domain"
              details={describeDomain}
              rowName="interface"
              rowCount={({ name }) => interfacesOf(name).length}
              onAddRow={({ name }) => setIfaceForm({ domain: name })}
              actions={(domain) => {
                const target = `OpenFabric domain ${domain.name}`
                return (
                  <>
                    {domain.queued !== 'deleted' && (
                      <RowAction kind="edit" target={target} onClick={() => setForm({ domain })} />
                    )}
                    <DeleteAction
                      row={domain}
                      path={openfabricPath('domain', domain.name)}
                      target={target}
                      warning={isisLossWarning(`the routers in domain ${domain.name}`)}
                    />
                  </>
                )
              }}
              table={({ name: domain }) => (
                <DataTable
                  embedded
                  rows={interfacesOf(domain)}
                  rowKey={({ name }) => name}
                  columns={ISIS_INTERFACE_COLUMNS.openfabric}
                  badges={(iface) => isPassive(iface) && <Badge color="gray">Passive</Badge>}
                  actions={(iface) => {
                    const target = `OpenFabric interface ${iface.name}`
                    return (
                      <>
                        {iface.queued !== 'deleted' && (
                          <RowAction kind="edit" target={target} onClick={() => setIfaceForm({ domain, iface })} />
                        )}
                        <DeleteAction
                          row={iface}
                          path={openfabricInterfacePath(domain, iface.name)}
                          target={target}
                          warning={isPassive(iface) ? undefined : isisLossWarning(`OpenFabric routers on ${iface.name}`)}
                        />
                      </>
                    )
                  }}
                  empty="No interfaces yet."
                />
              )}
              empty="No domains yet."
            />
          </Section>
          <Section title="Settings">
            <SettingsForm<{ net: string }>
              target="OpenFabric"
              saved={openfabric}
              committed={openfabric.committed}
              toOps={(before, after) => fieldOps(openfabricPath(), before, after, { net: ['net'] })}
            >
              {(form) => <NetField {...fieldOf(form)('net')} submitted={form.submitted} />}
            </SettingsForm>
          </Section>
        </div>
      </ServiceSwitch>
      {form && (
        <DomainForm
          domain={form.domain}
          committed={parseOpenfabricDomains(data?.data).find(({ name }) => name === form.domain?.name)}
          domains={domains}
          onClose={() => setForm(undefined)}
        />
      )}
      {ifaceForm && (
        <IsisInterfaceForm
          protocol="openfabric"
          area={`OpenFabric domain ${ifaceForm.domain}`}
          path={(name) => openfabricInterfacePath(ifaceForm.domain, name)}
          iface={ifaceForm.iface}
          interfaces={interfacesOf(ifaceForm.domain)}
          checkName={(name) => movedError(name, ifaceForm.domain)}
          onClose={() => setIfaceForm(undefined)}
        />
      )}
    </LoadState>
  )
}

const describeDomain = ({ tier, overload, password }: OpenfabricDomain) =>
  [
    tier && `tier ${tier}`,
    overload && 'no traffic through this router',
    password.authentication && 'with a password',
  ]
    .filter(Boolean)
    .join(', ')

interface DomainFormProps {
  domain?: Queued<OpenfabricDomain>
  /** As it is on the router. */
  committed?: OpenfabricDomain
  domains: Queued<OpenfabricDomain>[]
  onClose: () => void
}

function DomainForm({ domain, committed, domains, onClose }: DomainFormProps) {
  return (
    <EntryDrawer
      noun="domain"
      area="OpenFabric"
      entry={domain}
      blank={blankOpenfabricDomain()}
      rows={domains}
      toOps={openfabricDomainToOps}
      namePlaceholder="fabric"
      nameHint="A name for it on this router. The other routers don't need the same."
      checkName={domainNameError}
      onClose={onClose}
    >
      {(form) => {
        const { values, update, submitted } = form
        return (
          <>
            <Fieldset legend="Password">
              <IsisPasswordFields
                value={values.password}
                onChange={(changed) => update('password', { ...values.password, ...changed })}
                submitted={submitted}
                saved={domain?.password}
                path={openfabricPath('domain', values.name.trim(), 'domain-password')}
                hint="Protects what the routers announce. Has to be the same on all of them, or their routes are missing."
                md5Hint={DOMAIN_MD5_HINT}
                error={
                  committed?.password.authentication && !values.password.authentication
                    ? "VyOS can't remove it. Delete the domain, commit, and add it again without a password."
                    : undefined
                }
              />
            </Fieldset>
            <OverloadField {...form} />
            <OptionGroup legend="Timers" values={values} keys={[...ISIS_TIMERS]}>
              <LspTimerFields {...form} shortest={{ lspLifetime: 360, lspRefresh: 1 }} />
            </OptionGroup>
            <OptionGroup legend="More options" values={values} keys={['tier', 'purgeOriginator', 'logChanges']}>
              <Stack gap="xs">
                <TextField
                  label="Tier"
                  inputMode="numeric"
                  placeholder="automatic"
                  {...fieldOf(form)('tier')}
                  error={numberError(values.tier, 0, 14)}
                  hint="Where the router is in the fabric: 0 for the switches at the racks, and one more for each step towards the center. Set it for a few of them, the others find out themselves."
                />
                <PurgeOriginatorField {...form} />
                <LogChangesField {...form} />
              </Stack>
            </OptionGroup>
          </>
        )
      }}
    </EntryDrawer>
  )
}
