import { Alert, Anchor, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CheckGroupField from '../../components/CheckGroupField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import SecretField from '../../components/SecretField'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import GeoipDatabase from '../../components/firewall/GeoipDatabase'
import { useFlowtableNames } from '../../hooks/useFlowtableNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError, quotesError } from '../../lib/fieldChecks'
import {
  blankGlobalOptions,
  GLOBAL_OPTIONS_PATH,
  globalOptionsToOps,
  parseGlobalOptions,
  type FirewallGlobalOptions,
} from '../../lib/firewallGlobalOptions'
import { LOG_LEVELS } from '../../lib/firewallRuleForm'

type Key<T> = { [K in keyof FirewallGlobalOptions]: FirewallGlobalOptions[K] extends T ? K : never }[keyof FirewallGlobalOptions]
type Option = { key: Key<string>; label: string; hint: string; empty: string; options?: string[] }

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

const STATES = [
  {
    action: 'establishedAction',
    log: 'establishedLog',
    logLevel: 'establishedLogLevel',
    label: 'Established connections',
    hint: 'Packets of a connection that has already seen a reply.',
  },
  {
    action: 'relatedAction',
    log: 'relatedLog',
    logLevel: 'relatedLogLevel',
    label: 'Related connections',
    hint: 'New connections that belong to an existing one, such as an FTP transfer or an ICMP error.',
  },
  {
    action: 'invalidAction',
    log: 'invalidLog',
    logLevel: 'invalidLogLevel',
    label: 'Invalid packets',
    hint: "Packets that don't fit to any known connection, often damaged or forged.",
  },
] as const

const CHECKS = ['strict', 'loose', 'disable']

const ROUTING: Option[] = [
  {
    key: 'sourceValidation',
    label: 'IPv4 source validation',
    empty: 'Not set (disable)',
    options: CHECKS,
    hint: 'Drops packets with a forged sender. strict: the way back to the sender must lead through the interface that the packet came from. loose: there must be any way back.',
  },
  {
    key: 'ipv6SourceValidation',
    label: 'IPv6 source validation',
    empty: 'Not set (disable)',
    options: CHECKS,
    hint: 'The same for IPv6.',
  },
  {
    key: 'sendRedirects',
    label: 'Send redirects',
    empty: 'Not set (enable)',
    hint: 'Tells a device in the same network if another router there is the shorter way.',
  },
  {
    key: 'receiveRedirects',
    label: 'Accept IPv4 redirects',
    empty: 'Not set (disable)',
    hint: 'Lets other devices change which way the router sends its packets. Attackers can misuse that.',
  },
  {
    key: 'ipv6ReceiveRedirects',
    label: 'Accept IPv6 redirects',
    empty: 'Not set (disable)',
    hint: 'The same for IPv6.',
  },
  {
    key: 'ipv6SrcRoute',
    label: 'Accept source-routed IPv6 packets',
    empty: 'Not set (disable)',
    hint: 'Only those with a type 2 routing header, which Mobile IPv6 uses.',
  },
  {
    key: 'directedBroadcast',
    label: 'Forward directed broadcasts',
    empty: 'Not set (enable)',
    hint: 'Passes on packets to the broadcast address of another network, for example for Wake-on-LAN.',
  },
  {
    key: 'twaHazardsProtection',
    label: 'Protect closed TCP connections',
    empty: 'Not set (disable)',
    hint: 'Ignores resets for connections that were just closed (RFC 1337), so that delayed packets of an old connection can\'t get into a new one.',
  },
]

const TIMEOUTS: { key: Key<string>; label: string; standard: string; hint?: string }[] = [
  {
    key: 'timeoutTcpEstablished',
    label: 'TCP, open',
    standard: '432000',
    hint: 'How long the router remembers a connection without any traffic. A shorter time frees memory, but can cut off quiet connections such as SSH.',
  },
  { key: 'timeoutTcpSynSent', label: 'TCP, first packet sent', standard: '120' },
  { key: 'timeoutTcpSynRecv', label: 'TCP, first packet answered', standard: '60' },
  { key: 'timeoutTcpFinWait', label: 'TCP, being closed (fin-wait)', standard: '120' },
  { key: 'timeoutTcpCloseWait', label: 'TCP, being closed (close-wait)', standard: '60' },
  { key: 'timeoutTcpLastAck', label: 'TCP, being closed (last-ack)', standard: '30' },
  { key: 'timeoutTcpTimeWait', label: 'TCP, closed (time-wait)', standard: '120' },
  { key: 'timeoutTcpClose', label: 'TCP, reset', standard: '10' },
  {
    key: 'timeoutUdpStream',
    label: 'UDP, both directions',
    standard: '180',
    hint: 'After several packets in both directions, such as a call or a VPN.',
  },
  { key: 'timeoutUdpOther', label: 'UDP, other', standard: '30' },
  { key: 'timeoutIcmp', label: 'ICMP', standard: '30' },
  { key: 'timeoutOther', label: 'Other protocols', standard: '600' },
]

const BRIDGED = ['arp', 'dhcp', 'pppoe', 'pppoe-discovery', '802.1q', '802.1ad', 'wol']

export default function GlobalOptionsPage() {
  const { node, loaded, isError } = useQueuedConfig('firewall')
  const flowtables = useFlowtableNames()
  const { committed, queued: _, hasMaxmindKey, ...saved } = node(parseGlobalOptions, GLOBAL_OPTIONS_PATH)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
      <SettingsForm<FirewallGlobalOptions>
        target="global firewall"
        saved={saved}
        committed={committed}
        toOps={globalOptionsToOps}
        long
      >
        {({ values, update, submitted }) => {
          const isUnset = (keys: (keyof FirewallGlobalOptions)[]) =>
            keys.every((key) => JSON.stringify(values[key]) === JSON.stringify(blankGlobalOptions[key]))
          const selects = (list: Option[]) => (
            <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="xs">
              {list.map(({ key, options = ['enable', 'disable'], ...field }) => (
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
              <Fieldset legend="ICMP and hardening">{selects(HARDENING)}</Fieldset>
              <Fieldset legend="Connection states, checked before all rules">
                <Stack gap="xs">
                  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                    {STATES.map(({ action, log, logLevel, label, hint }) => (
                      <Stack key={action} gap="xs">
                        <SelectField
                          label={label}
                          hint={hint}
                          options={['accept', 'drop', 'reject']}
                          empty="Not set"
                          value={values[action]}
                          onChange={(value) => update(action, value)}
                        />
                        <CheckField
                          label={`Log ${label.toLowerCase()}`}
                          value={values[log]}
                          onChange={(value) => update(log, value)}
                          hint={
                            log === 'establishedLog'
                              ? 'A line in the firewall log for almost every packet. Only for a short time.'
                              : undefined
                          }
                        />
                        {(values[log] || values[logLevel]) && (
                          <SelectField
                            label={`Log level for ${label.toLowerCase()}`}
                            options={LOG_LEVELS}
                            empty="Default (warn)"
                            value={values[logLevel]}
                            onChange={(value) => update(logLevel, value)}
                          />
                        )}
                      </Stack>
                    ))}
                  </SimpleGrid>
                  {['drop', 'reject'].includes(values.establishedAction) && (
                    <Alert color="red" py="xs">
                      This blocks all connections through and to the router after their first packets, so you can lose
                      access to it, including this app. Use Safe apply for the commit.
                    </Alert>
                  )}
                </Stack>
              </Fieldset>
              <OptionalFieldset legend="Redirects and source validation" empty={isUnset(ROUTING.map(({ key }) => key))}>
                <Stack gap="xs">
                  {selects(ROUTING)}
                  {[values.sourceValidation, values.ipv6SourceValidation].some((value) => ['strict', 'loose'].includes(value)) && (
                    <Alert color="yellow" py="xs">
                      Packets without a matching route back are dropped before all rules. If the router reaches you
                      another way than you reach it, for example with several uplinks, you can lose access, including
                      this app. Use Safe apply for the commit.
                    </Alert>
                  )}
                </Stack>
              </OptionalFieldset>
              <OptionalFieldset
                legend="Timeouts of idle connections (seconds)"
                empty={isUnset(TIMEOUTS.map(({ key }) => key))}
              >
                <Text size="xs" c="dimmed" mb="xs">
                  For only some of the connections, see{' '}
                  <Anchor component={Link} to="/system/more/conntrack" inherit>
                    Connection tracking
                  </Anchor>
                  .
                </Text>
                <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="xs">
                  {TIMEOUTS.map(({ key, label, standard, hint }) => (
                    <TextField
                      key={key}
                      label={label}
                      hint={hint}
                      inputMode="numeric"
                      placeholder={`Default (${standard})`}
                      value={values[key]}
                      onChange={(value) => update(key, value)}
                      error={numberError(values[key], 1, 21474836)}
                    />
                  ))}
                </SimpleGrid>
              </OptionalFieldset>
              <OptionalFieldset
                legend="Domain names and remote groups"
                empty={isUnset(['resolverInterval', 'resolverCache'])}
              >
                <Stack gap="xs">
                  <TextField
                    label="Look up every (seconds)"
                    inputMode="numeric"
                    placeholder="Default (300)"
                    value={values.resolverInterval}
                    onChange={(value) => update('resolverInterval', value)}
                    error={numberError(values.resolverInterval, 10, 3600)}
                    hint="How often VyOS looks up the domain names in rules and groups, and loads the remote groups without a time of their own."
                  />
                  <CheckField
                    label="Keep the last addresses if a lookup fails"
                    value={values.resolverCache}
                    onChange={(value) => update('resolverCache', value)}
                    hint="Otherwise, a domain name has no addresses until the DNS server answers again. Remote groups always keep their last list."
                  />
                </Stack>
              </OptionalFieldset>
              <OptionalFieldset
                legend="Source of the country database (GeoIP)"
                empty={
                  isUnset(['geoipProvider', 'maxmindAccount', 'maxmindKey', 'maxmindLite', 'geoipSource', 'geoipVrf']) &&
                  !hasMaxmindKey
                }
              >
                <Stack gap="xs">
                  <SelectField
                    label="Provider"
                    options={['db-ip', 'maxmind']}
                    labels={{ 'db-ip': 'DB-IP (free)', maxmind: 'MaxMind' }}
                    empty="Default (DB-IP)"
                    value={values.geoipProvider}
                    onChange={(value) => update('geoipProvider', value)}
                    hint="A change applies with the next update of the database. VyOS 2025.11 only has DB-IP, and none of these options."
                  />
                  {(values.geoipProvider === 'maxmind' || values.maxmindAccount || hasMaxmindKey) && (
                    <>
                      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                        <TextField
                          label="MaxMind account ID"
                          required={values.geoipProvider === 'maxmind'}
                          value={values.maxmindAccount}
                          onChange={(value) => update('maxmindAccount', value)}
                          error={
                            quotesError(values.maxmindAccount) ??
                            (submitted &&
                              values.geoipProvider === 'maxmind' &&
                              !values.maxmindAccount.trim() &&
                              'Enter the ID of your account.')
                          }
                        />
                        <SecretField
                          label="MaxMind license key"
                          required={values.geoipProvider === 'maxmind'}
                          value={values.maxmindKey}
                          onChange={(value) => update('maxmindKey', value)}
                          isSet={hasMaxmindKey}
                          path={[...GLOBAL_OPTIONS_PATH, 'geoip', 'maxmind-license-key']}
                          error={
                            (values.maxmindKey && quotesError(values.maxmindKey)) ||
                            (submitted &&
                              values.geoipProvider === 'maxmind' &&
                              !values.maxmindKey &&
                              (values.maxmindKey === null || !hasMaxmindKey) &&
                              'Enter a license key.')
                          }
                        />
                      </SimpleGrid>
                      <CheckField
                        label="Use the free database (GeoLite)"
                        value={values.maxmindLite}
                        onChange={(value) => update('maxmindLite', value)}
                        hint="Without this, your account needs a subscription for GeoIP2."
                      />
                    </>
                  )}
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <TextField
                      label="Download from address"
                      placeholder="any"
                      value={values.geoipSource}
                      onChange={(value) => update('geoipSource', value)}
                      error={ipAddressError(values.geoipSource)}
                      hint="The address of the router that the download uses. VyOS 2026.11 and older don't have this option."
                    />
                    <VrfField
                      label="Download through VRF"
                      value={values.geoipVrf}
                      onChange={(value) => update('geoipVrf', value)}
                      hint="VyOS 2026.11 and older don't have this option."
                    />
                  </SimpleGrid>
                </Stack>
              </OptionalFieldset>
              <OptionalFieldset
                legend="Bridges and flowtables"
                empty={isUnset(['bridgedIpv4', 'bridgedIpv6', 'bridgedAcceptInvalid', 'offloadTarget'])}
              >
                <Stack gap="xs">
                  <CheckField
                    label="Apply IPv4 rules to bridged traffic"
                    value={values.bridgedIpv4}
                    onChange={(value) => update('bridgedIpv4', value)}
                    hint="Otherwise, the IPv4 rulesets don't see traffic between the ports of a bridge. Use this if the same rules should apply there as between networks. For rules of their own, also by MAC address or VLAN, use the bridge rulesets."
                  />
                  <CheckField
                    label="Apply IPv6 rules to bridged traffic"
                    value={values.bridgedIpv6}
                    onChange={(value) => update('bridgedIpv6', value)}
                  />
                  <CheckGroupField
                    label="Bridged frames to accept although they look invalid"
                    options={BRIDGED}
                    value={values.bridgedAcceptInvalid}
                    onChange={(value) => update('bridgedAcceptInvalid', value)}
                    hint="Connection tracking doesn't know these protocols. Only used by the bridge ruleset output."
                  />
                  <SuggestField
                    label="Offload established connections to flowtable"
                    placeholder="none"
                    suggestions={flowtables}
                    value={values.offloadTarget}
                    onChange={(value) => update('offloadTarget', value)}
                    hint="Forwards them faster, past the rulesets and most of the router's processing. VyOS 2025.11 does not have this yet."
                  />
                </Stack>
              </OptionalFieldset>
            </Stack>
          )
        }}
      </SettingsForm>
      <div className="mt-6">
        <GeoipDatabase />
      </div>
    </LoadState>
  )
}
