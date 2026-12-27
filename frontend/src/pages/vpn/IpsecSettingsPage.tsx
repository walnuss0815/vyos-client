import { SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import InterfaceField from '../../components/InterfaceField'
import LoadState from '../../components/LoadState'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { numberError } from '../../lib/fieldChecks'
import { accelPppPath, parseAccelPpp } from '../../lib/vpnAccelPppForm'
import { fieldOf } from '../../lib/formFields'
import { ipsecPath, ipsecSettingsToOps, parseIpsec, type IpsecSettings } from '../../lib/vpnIpsecForm'

function factorError(input: string) {
  const value = input.trim()
  if (value === '' || (/^\d+(\.\d+)?$/.test(value) && Number(value) >= 1 && Number(value) <= 5)) return
  return 'Enter a number from 1 to 5, like 1.8.'
}

export default function IpsecSettingsPage() {
  const { node, loaded, isError } = useQueuedConfig('vpn')
  const ipsec = node(parseIpsec, ipsecPath())
  const l2tp = node((vpn) => parseAccelPpp(vpn, 'l2tp'), accelPppPath('l2tp'))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <ServiceSwitch
        name="IPsec"
        path={ipsecPath()}
        service={ipsec}
        warning={`All tunnels and connected clients are cut, and all peers, connections, groups and keys are deleted. If you reach this app through one of them, you lose access.${
          l2tp.enabled ? ' L2TP stays on, but without encryption.' : ''
        }`}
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
              </Stack>
            )
          }}
        </SettingsForm>
      </ServiceSwitch>
    </LoadState>
  )
}
