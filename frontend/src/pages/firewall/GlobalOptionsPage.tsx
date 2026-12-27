import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  GLOBAL_OPTIONS_PATH,
  globalOptionsToOps,
  parseGlobalOptions,
  type FirewallGlobalOptions,
} from '../../lib/firewallGlobalOptions'

type Option = { key: keyof FirewallGlobalOptions; label: string; hint: string; empty: string }

const HARDENING: Option[] = [
  {
    key: 'allPing',
    label: 'Answer pings',
    empty: 'Not set (enable)',
    hint: "Whether the router answers IPv4 pings to its own addresses. Firewall rules can still block them.",
  },
  {
    key: 'broadcastPing',
    label: 'Answer broadcast pings',
    empty: 'Not set (disable)',
    hint: 'Pings to a broadcast address, such as 192.168.1.255. Answering them can help attackers to flood others.',
  },
  {
    key: 'synCookies',
    label: 'TCP SYN cookies',
    empty: 'Not set (enable)',
    hint: 'Protects against floods of half-open connections: the router only remembers a connection once it is complete.',
  },
  {
    key: 'logMartians',
    label: 'Log impossible addresses',
    empty: 'Not set (enable)',
    hint: 'Logs packets with a source or destination that can\'t be right on that interface ("martians"). Helps to find forged packets and routing mistakes.',
  },
  {
    key: 'ipSrcRoute',
    label: 'Accept source-routed packets',
    empty: 'Not set (disable)',
    hint: 'Lets the sender choose the path through the network. Hardly ever needed, and often used to get around filters.',
  },
]

const STATES: Option[] = [
  {
    key: 'establishedAction',
    label: 'Established connections',
    empty: 'Not set',
    hint: 'Packets of a connection that has already seen a reply.',
  },
  {
    key: 'relatedAction',
    label: 'Related connections',
    empty: 'Not set',
    hint: 'New connections that belong to an existing one, such as an FTP transfer or an ICMP error.',
  },
  {
    key: 'invalidAction',
    label: 'Invalid packets',
    empty: 'Not set',
    hint: "Packets that don't fit to any known connection, often damaged or forged.",
  },
]

export default function GlobalOptionsPage() {
  const { node, loaded, isError } = useQueuedConfig('firewall')
  const { committed, queued: _, ...saved } = node(parseGlobalOptions, GLOBAL_OPTIONS_PATH)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
      <SettingsForm<FirewallGlobalOptions>
        target="global firewall"
        saved={saved}
        committed={committed}
        toOps={globalOptionsToOps}
      >
        {({ values, update }) => {
          const fields = (list: Option[], options: string[]) => (
            <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="xs">
              {list.map(({ key, ...field }) => (
                <SelectField
                  key={key}
                  {...field}
                  options={options}
                  value={values[key]}
                  onChange={(value) => update(key, value)}
                />
              ))}
            </SimpleGrid>
          )
          return (
            <Stack gap="sm">
              <Fieldset legend="ICMP and hardening">{fields(HARDENING, ['enable', 'disable'])}</Fieldset>
              <Fieldset legend="Connection states, checked before all rules">
                <Stack gap="xs">
                  {fields(STATES, ['accept', 'drop', 'reject'])}
                  {['drop', 'reject'].includes(values.establishedAction) && (
                    <Alert color="red" py="xs">
                      This blocks all connections through and to the router after their first packets, so you can lose
                      access to it, including this app. Use Safe apply for the commit.
                    </Alert>
                  )}
                </Stack>
              </Fieldset>
            </Stack>
          )
        }}
      </SettingsForm>
    </LoadState>
  )
}
