import { Code, SimpleGrid, Stack, Text } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { domainError, numberError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  blackboxToOps,
  DNS_QUERY_TYPES,
  newDnsProbe,
  newPing,
  type BlackboxValues,
  type PingProbe,
} from '../../lib/serviceBlackboxForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import ListenFields from './ListenFields'
import OpenPortNote from './OpenPortNote'

const nameError = (name: string) => /[\s'"]/.test(name) && "Can't contain spaces or quotes."

interface BlackboxFormProps {
  name: string
  config: QueuedNode<BlackboxValues>
}

export default function BlackboxForm({ name, config }: BlackboxFormProps) {
  const pingWorks = useIsSince(2026, 11)

  return (
    <SettingsForm<BlackboxValues> target={name} saved={config} committed={config.committed} toOps={blackboxToOps}>
      {({ values, update, submitted }) => {
        const { pings, dns } = values
        const names = [...pings, ...dns].map((probe) => probe.name)
        return (
          <Stack gap="sm">
            <Text size="sm">
              Prometheus asks the router to check another host, and the router answers whether it could reach it. The
              host is in the request, such as <Code>/probe?module=ping&target=192.0.2.1</Code>, and the module is the
              name of a check below.
            </Text>
            <OpenPortNote everywhere={values.listenAddresses.length === 0}>
              There is no login: whoever reaches the port can have the router check any host, also in your internal
              networks.
            </OpenPortNote>
            <ListenFields values={values} update={update} defaultPort="9115" hint="Addresses of the router." />
            <EntriesField
              legend="Checks with a ping"
              entryName="ping check"
              entries={pings}
              onChange={(value) => update('pings', value)}
              blank={newPing}
            >
              {(probe, change, isNew) => (
                <Stack gap="xs">
                  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                    <EntryNameField
                      names={names}
                      value={probe.name}
                      onChange={(name) => change({ name })}
                      isNew={isNew}
                      submitted={submitted}
                      placeholder="ping"
                      check={nameError}
                      hint={pingWorks ? undefined : 'This version of VyOS has a bug: checks with a ping always fail.'}
                    />
                    <ProtocolFields probe={probe} change={change} />
                  </SimpleGrid>
                  <Fallback probe={probe} change={change} />
                </Stack>
              )}
            </EntriesField>
            <EntriesField
              legend="Checks of DNS servers"
              entryName="DNS check"
              entries={dns}
              onChange={(value) => update('dns', value)}
              blank={newDnsProbe}
            >
              {(probe, change, isNew) => (
                <Stack gap="xs">
                  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                    <EntryNameField
                      names={names}
                      value={probe.name}
                      onChange={(name) => change({ name })}
                      isNew={isNew}
                      submitted={submitted}
                      placeholder="dns"
                      check={nameError}
                    />
                    <TextField
                      label="Ask for"
                      required
                      placeholder="example.com"
                      value={probe.queryName}
                      onChange={(queryName) => change({ queryName })}
                      error={domainError(probe.queryName) ?? (submitted && !probe.queryName.trim() && 'Enter a name.')}
                    />
                    <SelectField
                      label="Record type"
                      options={DNS_QUERY_TYPES}
                      empty="Default (ANY)"
                      value={probe.queryType}
                      onChange={(queryType) => change({ queryType })}
                      hint="Many DNS servers refuse to answer ANY."
                    />
                    <ProtocolFields probe={probe} change={change} />
                  </SimpleGrid>
                  <Fallback probe={probe} change={change} />
                </Stack>
              )}
            </EntriesField>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

type Probe = Omit<PingProbe, 'name'>

interface ProbeFieldsProps {
  probe: Probe
  change: (values: Partial<Probe>) => void
}

function ProtocolFields({ probe, change }: ProbeFieldsProps) {
  return (
    <>
      <SelectField
        label="Preferred protocol"
        options={['ipv4', 'ipv6']}
        labels={{ ipv4: 'IPv4', ipv6: 'IPv6' }}
        empty="Default (IPv6)"
        value={probe.protocol}
        onChange={(protocol) => change({ protocol })}
      />
      <TextField
        label="Give up after (seconds)"
        inputMode="numeric"
        placeholder="5"
        value={probe.timeout}
        onChange={(timeout) => change({ timeout })}
        error={numberError(probe.timeout, 1, 60)}
      />
    </>
  )
}

function Fallback({ probe, change }: ProbeFieldsProps) {
  return (
    <CheckField
      label="Use the other protocol if the host doesn't have the preferred one"
      value={probe.fallback}
      onChange={(fallback) => change({ fallback })}
      hint="Otherwise, the check fails for such a host."
    />
  )
}
