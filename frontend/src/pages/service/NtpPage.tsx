import { Button, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import NtpStatusPanel, { NtpSourceBadge } from '../../components/service/NtpStatusPanel'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { useNtpStatus } from '../../hooks/useServiceStatus'
import { child } from '../../lib/configTree'
import { cidrError, listenAddressError, newNameError, numberError, onePerFamilyError } from '../../lib/fieldChecks'
import { matchNtpSources } from '../../lib/ntpSources'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  BLANK_NTP_SERVER,
  NTP_LEAP_SECOND_MODES,
  ntpPath,
  ntpServerPath,
  ntpServerToOps,
  ntpToOps,
  parseNtpServers,
  type NtpConfig,
  type NtpServer,
  type NtpServerValues,
  type NtpValues,
} from '../../lib/serviceNtpForm'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'NTP'

const OPTIONS: { key: keyof NtpServerValues; label: string; short: string; hint: string }[] = [
  {
    key: 'pool',
    label: 'Pool of servers',
    short: 'pool',
    hint: 'The name stands for several servers, and more than one of them is used.',
  },
  { key: 'prefer', label: 'Preferred', short: 'preferred', hint: 'Chosen over other servers that are just as good.' },
  {
    key: 'nts',
    label: 'Encrypted with NTS',
    short: 'NTS',
    hint: 'Protects against forged answers. The server has to support it.',
  },
  {
    key: 'noselect',
    label: 'Only watch',
    short: 'only watched',
    hint: 'The server is asked, but its time is never used.',
  },
  {
    key: 'interleave',
    label: 'Interleaved mode',
    short: 'interleaved',
    hint: "More exact if both ends measure the time in their network card. Older versions of VyOS don't have this option.",
  },
  {
    key: 'ptp',
    label: 'Over PTP',
    short: 'PTP',
    hint: "Sends the packets as PTP, because some network cards only measure the time of those. Older versions of VyOS don't have this option.",
  },
]

const columns: Column<Queued<NtpServer>>[] = [
  { label: 'Server', render: (server) => server.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Options',
    render: (server) =>
      OPTIONS.filter(({ key }) => server[key])
        .map(({ short }) => short)
        .join(', '),
  },
]

export default function NtpPage() {
  const { ntp, rows, data, loaded, isError } = useServiceConfig()
  const servers = rows(
    (service) => parseNtpServers(child(service, 'ntp')),
    (server) => ntpServerPath(server.name),
  )
  const [form, setForm] = useState<{ server?: NtpServer }>()

  const status = useNtpStatus(ntp.committed.enabled)
  const committed = parseNtpServers(child(data?.data, 'ntp'))
  const { byServer, others } = matchNtpSources(
    committed.map((server) => server.name),
    status.data?.sources ?? [],
  )
  const stateColumn: Column<Queued<NtpServer>> = {
    label: 'State',
    render: ({ name }) => {
      const source = byServer.get(name)
      const watched = committed.some((server) => server.name === name && server.noselect)
      return source && <NtpSourceBadge source={source} watched={watched} />
    },
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch name={NAME} path={ntpPath()} service={ntp}>
        {ntp.committed.enabled && <NtpStatusPanel query={status} others={others} />}
        <Section title="Servers" action={<Button onClick={() => setForm({})}>Add server</Button>}>
          <DataTable
            rows={servers}
            rowKey={(server) => server.name}
            columns={byServer.size > 0 ? [...columns, stateColumn] : columns}
            actions={(server) => {
              const target = `NTP server ${server.name}`
              return (
                <>
                  {server.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setForm({ server })} />
                  )}
                  <DeleteAction row={server} path={ntpServerPath(server.name)} target={target} />
                </>
              )
            }}
            empty="No NTP servers yet. Without any, the router's clock is not corrected."
          />
        </Section>
        <Section title="Settings">
          <NtpSettings config={ntp} />
        </Section>
      </ServiceSwitch>
      {form && <ServerForm server={form.server} servers={servers} ptp={ntp.ptp} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

interface ServerFormProps {
  /** undefined = adding a new server. */
  server?: NtpServer
  servers: Queued<NtpServer>[]
  /** Whether PTP is on, without which VyOS rejects it for a server. */
  ptp: boolean
  onClose: () => void
}

function ServerForm({ server, servers, ptp, onClose }: ServerFormProps) {
  const [nameInput, setNameInput] = useState(server?.name ?? '')
  const [values, setValues] = useState<NtpServerValues>(server ?? BLANK_NTP_SERVER)

  const name = nameInput.trim()
  const ops = ntpServerToOps(name, server, values)

  return (
    <FormDrawer
      title={server ? `Edit NTP server ${name}` : 'Add NTP server'}
      dirty={server ? ops.length > 0 : name !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: server ? 'changed' : 'new', text: `NTP server ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Server"
            required={!server}
            disabled={!!server}
            data-autofocus={server ? undefined : true}
            placeholder="0.pool.ntp.org"
            value={nameInput}
            onChange={setNameInput}
            error={
              !server &&
              (submitted || name) &&
              (newNameError(name, servers) ?? (/[\s/]/.test(name) && 'Enter an address or a host name.'))
            }
          />
          {OPTIONS.filter(({ key }) => key !== 'ptp' || ptp || values.ptp).map(({ key, label, hint }) => (
            <CheckField
              key={key}
              label={label}
              hint={hint}
              value={values[key]}
              onChange={(value) => setValues((v) => ({ ...v, [key]: value }))}
            />
          ))}
        </Stack>
      )}
    </FormDrawer>
  )
}

function NtpSettings({ config }: { config: QueuedNode<NtpConfig> }) {
  return (
    <SettingsForm<NtpValues> target={NAME} saved={config} committed={config.committed} toOps={ntpToOps}>
      {({ values, update }) => {
        const field = <K extends keyof NtpValues>(key: K) => ({
          value: values[key],
          onChange: (value: NtpValues[K]) => update(key, value),
        })
        return (
          <Stack gap="sm">
            <Fieldset legend="Time for other devices">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <ListField
                  label="Allowed clients"
                  placeholder="none"
                  {...field('allowClientAddresses')}
                  check={cidrError}
                  hint="Addresses and networks that may ask this router for the time. Without any, nobody can."
                />
                <ListField
                  label="Listen addresses"
                  placeholder="all"
                  {...field('listenAddresses')}
                  check={listenAddressError}
                  error={onePerFamilyError(values.listenAddresses)}
                  hint="Addresses of the router, at most one IPv4 and one IPv6 address."
                />
                <InterfaceField
                  label="Listen interface"
                  placeholder="all"
                  {...field('interface')}
                  hint="Has to be in the VRF below, if there is one."
                />
                <TextField
                  label="Local stratum"
                  inputMode="numeric"
                  placeholder="off"
                  {...field('localStratum')}
                  error={numberError(values.localStratum, 1, 15)}
                  hint="Offers the router's own clock while no server can be reached. Clients prefer sources with a lower number. Older versions of VyOS don't have this option."
                />
              </SimpleGrid>
            </Fieldset>
            <Fieldset legend="Requests to the servers">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <InterfaceField
                  label="Source interface"
                  placeholder="automatic"
                  {...field('sourceInterface')}
                  hint="Has to be in the VRF below, if there is one. Older versions of VyOS don't have this option."
                />
                <ListField
                  label="Source addresses"
                  placeholder="automatic"
                  {...field('sourceAddresses')}
                  check={listenAddressError}
                  error={onePerFamilyError(values.sourceAddresses)}
                  hint="Addresses of the router, at most one IPv4 and one IPv6 address. Older versions of VyOS don't have this option."
                />
              </SimpleGrid>
            </Fieldset>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <VrfField {...field('vrf')} />
              <SelectField
                label="Leap seconds"
                options={NTP_LEAP_SECOND_MODES}
                empty="Default (timezone)"
                {...field('leapSecond')}
                hint="timezone and system step the clock, smear spreads the second over hours, and ignore does nothing."
              />
            </SimpleGrid>
            <CheckField
              label="Allow PTP packets"
              {...field('ptp')}
              hint="Has to be on before a server can be used over PTP. Older versions of VyOS don't have this option."
            />
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
