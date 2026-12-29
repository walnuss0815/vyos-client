import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import CheckField from '../../components/CheckField'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { parseProfiles } from '../../lib/dmvpnForm'
import { numberError } from '../../lib/fieldChecks'
import { accelPppPath, parseAccelPpp } from '../../lib/vpnAccelPppForm'
import { fieldOf, type FormState } from '../../lib/formFields'
import {
  ipsecPath,
  ipsecSettingsToOps,
  parseIpsec,
  restartsIpsec,
  type IpsecSettings,
} from '../../lib/vpnIpsecForm'

function factorError(input: string) {
  const value = input.trim()
  if (value === '' || (/^\d+(\.\d+)?$/.test(value) && Number(value) >= 1 && Number(value) <= 5)) return
  return 'Enter a number from 1 to 5, like 1.8.'
}

const isSame = (a: string[], b: string[]) => a.join(' ') === b.join(' ')

export default function IpsecSettingsPage() {
  const interfaces = useInterfaceNames()
  const { node, loaded, isError } = useQueuedConfig('vpn')
  const ipsec = node(parseIpsec, ipsecPath())
  const { hasProfiles } = node((vpn) => ({ hasProfiles: parseProfiles(vpn).length > 0 }), ipsecPath('profile'))
  const l2tp = node((vpn) => parseAccelPpp(vpn, 'l2tp'), accelPppPath('l2tp'))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <ServiceSwitch
        name="IPsec"
        path={ipsecPath()}
        service={ipsec}
        warning={`All tunnels and connected clients are cut, and all peers, connections, groups and keys are deleted. If you reach this app through one of them, you lose access.${
          l2tp.enabled ? ' L2TP stays on, but without encryption.' : ''
        }${hasProfiles ? ' DMVPN tunnels stay on too, but without encryption.' : ''}`}
      >
        <SettingsForm<IpsecSettings>
          target="IPsec"
          saved={ipsec}
          committed={ipsec.committed}
          toOps={ipsecSettingsToOps}
        >
          {(form) => {
            const { values } = form
            const field = fieldOf(form)
            return (
              <Stack gap="sm">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <InterfaceField
                    label="Interface for virtual addresses"
                    placeholder="automatic"
                    {...field('interface')}
                    hint="Where the virtual addresses go that this router gets from a peer."
                  />
                  <TextField
                    label="First retry after (seconds)"
                    inputMode="numeric"
                    placeholder="4"
                    {...field('retransmissionTimeout')}
                    error={numberError(values.retransmissionTimeout, 1, 1000)}
                    hint="How long to wait for the answer of a peer."
                  />
                  <TextField
                    label="Retries"
                    inputMode="numeric"
                    placeholder="5"
                    {...field('retransmissionAttempts')}
                    error={numberError(values.retransmissionAttempts, 1, 65535)}
                  />
                  <TextField
                    label="Factor between retries"
                    inputMode="decimal"
                    placeholder="1.8"
                    {...field('retransmissionBase')}
                    error={factorError(values.retransmissionBase)}
                    hint="Each retry waits this much longer than the one before."
                  />
                </SimpleGrid>
                <CheckField
                  label="Don't add routes to the remote networks"
                  {...field('noRoutes')}
                  hint="You then need routes of your own, for example with VTI interfaces."
                />
                <CheckField
                  label="Install virtual addresses"
                  {...field('virtualIp')}
                  hint="If a peer gives this router an address, it is added to an interface."
                />
                <CheckField
                  label="FlexVPN"
                  {...field('flexvpn')}
                  hint="Tells peers that this router understands Cisco FlexVPN. Only for IKEv2."
                />
                <CheckField
                  label="Allow several sessions with the same ID"
                  {...field('noUniqueIds')}
                  hint="Otherwise, a new session of a peer can end its older one."
                />
                <ListField
                  label="Only on interfaces"
                  placeholder="all"
                  suggestions={interfaces}
                  {...field('listenOn')}
                  hint="IPsec ignores all other interfaces, also for tunnels that this router starts."
                />
                {isSame(values.listenOn, ipsec.listenOn) || (
                  <Alert color="yellow" py="xs">
                    If IPsec is running, this only counts after its next start, at the latest after a reboot of the
                    router. Tunnels and clients that come in through another interface don't connect anymore then. If you
                    reach this app through one of them, you lose access.
                  </Alert>
                )}
                <FloodFields {...form} />
                <LogFields {...form} />
                {restartsIpsec(ipsec, values) && (
                  <Alert color="yellow" py="xs">
                    VyOS restarts IPsec for the changed limits. All tunnels and connected clients are cut for a moment.
                    If you reach this app through one of them, use Safe apply.
                  </Alert>
                )}
              </Stack>
            )
          }}
        </SettingsForm>
      </ServiceSwitch>
    </LoadState>
  )
}

function FloodFields(form: FormState<IpsecSettings>) {
  const { values } = form
  const field = fieldOf(form)
  const { threads, cookieThreshold, cookiePerPeer, blockThreshold, halfOpenTimeout, dropHalfOpen, dropJobs } = values
  const all = [threads, cookieThreshold, cookiePerPeer, blockThreshold, halfOpenTimeout, dropHalfOpen, dropJobs]
  const MAX = 4294967295

  return (
    <OptionalFieldset legend="Protection against floods" empty={all.every((value) => value === '')}>
      <Text size="xs" c="dimmed" mb="xs">
        Attackers can send many connection attempts that they never finish. These limits decide when the router gets
        stricter. The defaults are fine for up to a few dozen clients. Older versions of VyOS don't have these options.
      </Text>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Check senders from (unfinished attempts)"
          inputMode="numeric"
          placeholder="10"
          {...field('cookieThreshold')}
          error={numberError(cookieThreshold, 1, 65535)}
          hint="From this many on, everyone first has to prove that their address is real (cookies)."
        />
        <TextField
          label="Check one address from"
          inputMode="numeric"
          placeholder="3"
          {...field('cookiePerPeer')}
          error={numberError(cookiePerPeer, 1, 65535)}
          hint="The same for the attempts of a single address. Should be lower than the number that blocks it."
        />
        <TextField
          label="Block one address from"
          inputMode="numeric"
          placeholder="5"
          {...field('blockThreshold')}
          error={numberError(blockThreshold, 1, 65535)}
          hint="More if many clients come from behind the same router."
        />
        <TextField
          label="Give up an attempt after (seconds)"
          inputMode="numeric"
          placeholder="30"
          {...field('halfOpenTimeout')}
          error={numberError(halfOpenTimeout, 1, 86400)}
        />
        <TextField
          label="Ignore new attempts from"
          inputMode="numeric"
          placeholder="never"
          {...field('dropHalfOpen')}
          error={numberError(dropHalfOpen, 0, MAX)}
          hint="With this many unfinished attempts, the router ignores all others. 0 is never."
        />
        <TextField
          label="Ignore new attempts from (waiting tasks)"
          inputMode="numeric"
          placeholder="never"
          {...field('dropJobs')}
          error={numberError(dropJobs, 0, MAX)}
          hint="The same for tasks that IPsec hasn't got to yet. 0 is never."
        />
        <TextField
          label="Threads"
          inputMode="numeric"
          placeholder="16"
          {...field('threads')}
          error={numberError(threads, 4, 1024)}
          hint="How many tasks IPsec works on at once. More only helps with hundreds of clients."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

const SUBSYSTEMS = 'dmn mgr ike chd job cfg knl net asn enc lib esp tls tnc imc imv pts any'.split(' ')

function LogFields(form: FormState<IpsecSettings>) {
  const { logLevel, logSubsystems } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset legend="Log" empty={!logLevel && logSubsystems.length === 0}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Level"
          options={['0', '1', '2']}
          labels={{ '0': '0: only the most important', '1': '1: also errors and key changes', '2': '2: details' }}
          empty="Default (1)"
          {...field('logLevel')}
        />
        <ListField
          label="Parts"
          placeholder="all"
          suggestions={SUBSYSTEMS}
          {...field('logSubsystems')}
          check={(part) => (SUBSYSTEMS.includes(part) ? undefined : `Use one of ${SUBSYSTEMS.join(', ')}.`)}
          hint="VyOS accepts this, but ignores it: the level counts for all parts."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}
