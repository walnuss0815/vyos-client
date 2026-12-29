import { SimpleGrid, Text } from '@mantine/core'
import { useBfdProfiles } from '../../hooks/useBfdProfiles'
import {
  asNumberError,
  holdTimeError,
  isInterfaceNeighbor,
  timesHint,
  type BgpPeerKind,
  type BgpPeerValues,
} from '../../lib/bgpForm'
import { numberError } from '../../lib/fieldChecks'
import CheckField from '../CheckField'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import { inheritingFields } from './inheritingFields'
import OptionGroup from './OptionGroup'

const COLUMNS = { base: 1, xs: 2 }

const ROLES = {
  provider: 'Provider: the neighbor is my customer',
  customer: 'Customer: the neighbor is my provider',
  peer: 'Peer: both are equal',
  'rs-server': 'Route server',
  'rs-client': 'Client of a route server',
}

interface BgpPeerOptionsProps {
  kind: BgpPeerKind
  name: string
  values: BgpPeerValues
  update: (changed: Partial<BgpPeerValues>) => void
  group?: BgpPeerValues
  systemAs: string
}

/** The rare options of a session, in folded groups. */
export default function BgpPeerOptions({ kind, name, values, update, group, systemAs }: BgpPeerOptionsProps) {
  const bfdProfiles = useBfdProfiles()
  const { text, choice, check } = inheritingFields(values, update, group)
  const groupOf = { values, group }
  const isNeighbor = kind === 'neighbor'
  const isOnInterface = isInterfaceNeighbor(kind, name)
  const timersHint = timesHint(values.keepalive, values.holdtime)

  function multihopError() {
    if (values.ebgpMultihop.trim()) {
      if (isOnInterface) return 'Not possible for a neighbor on an interface.'
      if (values.sourceInterface.trim()) return 'Not possible together with a source interface.'
      if (values.ttlSecurity.trim()) return 'Not possible together with the maximum distance.'
    }
    return numberError(values.ebgpMultihop, 1, 255)
  }

  function localAsError() {
    const localAs = values.localAs.trim()
    if (!localAs) return
    if (localAs === systemAs) return 'This is your own AS number already.'
    if (isNeighbor && localAs === values.remoteAs.trim()) return "This is the neighbor's AS number."
    const remoteAs = values.remoteAs.trim() || group?.remoteAs
    if (remoteAs && remoteAs === systemAs) return 'Only possible for a neighbor in another AS.'
    return asNumberError(localAs)
  }

  return (
    <>
      <OptionGroup
        legend="Connection"
        keys={[
          'shutdown',
          'passive',
          'updateSource',
          'ebgpMultihop',
          'ttlSecurity',
          'port',
          'sourceInterface',
          'disableConnectedCheck',
          'v6only',
        ]}
        {...groupOf}
      >
        <CheckField {...check('shutdown', 'Shut down')} hint="Ends the session and keeps the settings." />
        <CheckField
          {...check('passive', 'Passive')}
          hint="Waits for the neighbor to connect instead of connecting to it."
        />
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <InterfaceField
            label="Update source"
            {...text('updateSource', 'automatic')}
            hint="The interface or local address that the session comes from, such as lo or dum0."
          />
          <TextField
            label="Multihop TTL"
            inputMode="numeric"
            {...text('ebgpMultihop', 'none')}
            error={multihopError()}
            hint="For an external neighbor that isn't directly connected: how many hops away it can be."
          />
          <TextField
            label="Maximum distance in hops"
            inputMode="numeric"
            {...text('ttlSecurity', 'not checked')}
            error={numberError(values.ttlSecurity, 1, 254)}
            hint="TTL security: drops packets from farther away, which protects against forged ones. 1 for a direct neighbor. Both sides need it."
          />
          <TextField
            label="Port"
            inputMode="numeric"
            {...text('port', '179')}
            error={numberError(values.port, 1, 65535)}
            hint="Where the neighbor waits for connections."
          />
          {isNeighbor && !isOnInterface && (
            <InterfaceField
              label="Source interface"
              {...text('sourceInterface', 'automatic')}
              hint="Reaches the neighbor only through this interface."
            />
          )}
        </SimpleGrid>
        <CheckField
          {...check('disableConnectedCheck', "Allow a direct neighbor's loopback address")}
          hint="For external neighbors on the same link that use the address of a loopback or dummy interface. Without this, the session doesn't start."
        />
        {isOnInterface && (
          <CheckField
            {...check('v6only', 'Only over the link-local IPv6 address')}
            hint="Otherwise an IPv4 address with the length /30 or /31 on the interface is used if there is one."
          />
        )}
      </OptionGroup>

      <OptionGroup
        legend="Timers, BFD and restart"
        keys={['keepalive', 'holdtime', 'connectTimer', 'advertisementInterval', 'bfd', 'gracefulRestart']}
        {...groupOf}
      >
        {isNeighbor && (
          <SimpleGrid cols={COLUMNS} spacing="xs">
            <TextField
              label="Keepalive interval (seconds)"
              inputMode="numeric"
              {...text('keepalive', 'as in the settings')}
              error={numberError(values.keepalive, 1, 65535)}
            />
            <TextField
              label="Hold time (seconds)"
              inputMode="numeric"
              {...text('holdtime', 'as in the settings')}
              error={holdTimeError(values.holdtime)}
              hint="The session ends if nothing arrives for this long. Usually three times the keepalive interval. New times apply when the session starts the next time."
            />
            <TextField
              label="Connect again after (seconds)"
              inputMode="numeric"
              {...text('connectTimer', '120')}
              error={numberError(values.connectTimer, 1, 65535)}
            />
            <TextField
              label="Wait between updates (seconds)"
              inputMode="numeric"
              {...text('advertisementInterval', '0')}
              error={numberError(values.advertisementInterval, 0, 600)}
              hint="Collects changes for this long before it announces them."
            />
          </SimpleGrid>
        )}
        {timersHint && (
          <Text size="xs" c="dimmed">
            {timersHint}
          </Text>
        )}
        <CheckField
          {...check('bfd', 'BFD')}
          hint="Notices within a second that the neighbor is gone. The neighbor needs it too."
        />
        {values.bfd && (
          <>
            <SuggestField
              label="BFD profile"
              suggestions={bfdProfiles}
              {...text('bfdProfile', 'none')}
              hint="Its timers apply instead of the default ones."
            />
            <CheckField
              {...check('bfdControlPlane', 'Keep the routes while only the control plane is down')}
              hint="For neighbors that keep forwarding packets while their routing service restarts."
            />
            <CheckField
              {...check('bfdStrict', 'Only start the session when BFD is up')}
              hint="Both sides need it."
            />
            {values.bfdStrict && (
              <TextField
                label="Wait for BFD (seconds)"
                inputMode="numeric"
                {...text('bfdStrictHoldTime', 'automatic')}
                error={numberError(values.bfdStrictHoldTime, 1, 4294967295)}
                hint="VyOS 2025.11 does not have this option."
              />
            )}
          </>
        )}
        <SelectField
          label="Graceful restart"
          options={['enable', 'restart-helper', 'disable']}
          {...choice('gracefulRestart', 'As in the settings', {
            enable: 'On',
            'restart-helper': 'Only help the neighbor',
            disable: 'Off',
          })}
          hint="Keeps forwarding packets while the routing service of one side restarts."
        />
      </OptionGroup>

      <OptionGroup
        legend="Own AS number and role"
        keys={['localAs', 'localRole', 'enforceFirstAs', 'solo']}
        {...groupOf}
      >
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <TextField
            label="Own AS number for this neighbor"
            inputMode="numeric"
            {...text('localAs', systemAs || 'as in the settings')}
            error={localAsError()}
            hint="Pretends to be another AS, for example until the neighbor knows your new number."
          />
          {values.localAs.trim() && (
            <SelectField
              label="AS path"
              options={['no-prepend', 'no-prepend replace-as']}
              {...choice('localAsMode', 'Both numbers in both directions', {
                'no-prepend': 'Not added to received routes',
                'no-prepend replace-as': 'Neighbor only sees the other number',
              })}
            />
          )}
        </SimpleGrid>
        <SelectField
          label="Role of this router"
          options={Object.keys(ROLES)}
          {...choice('localRole', 'None', ROLES)}
          hint="Both sides then notice routes that are passed on where they don't belong. Applies when the session starts the next time."
        />
        {values.localRole && (
          <CheckField
            {...check('localRoleStrict', 'Only connect if the neighbor sends its role')}
          />
        )}
        {isNeighbor && (
          <CheckField
            {...check('enforceFirstAs', 'Only accept routes that start with the AS of the neighbor')}
            hint="Not for route servers, which leave out their own number."
          />
        )}
        <CheckField
          {...check('solo', "Don't send back routes to where they came from")}
          hint="In a peer group, VyOS 2025.11 does not have this option."
        />
      </OptionGroup>

      <OptionGroup
        legend="Capabilities"
        keys={[
          'capabilityExtendedNexthop',
          'capabilityDynamic',
          'capabilitySoftwareVersion',
          'overrideCapability',
          'strictCapabilityMatch',
          'disableCapabilityNegotiation',
        ]}
        {...groupOf}
      >
        <CheckField
          {...check('capabilityExtendedNexthop', 'IPv4 routes with an IPv6 next hop')}
          hint="Needed to exchange IPv4 routes over a link without IPv4 addresses. Neighbors on an interface have it already."
        />
        <CheckField
          {...check('capabilityDynamic', 'Change capabilities without a restart of the session')}
        />
        <CheckField {...check('capabilitySoftwareVersion', 'Tell the neighbor the software version')} />
        <CheckField
          {...check('overrideCapability', 'Ignore what the neighbor says it can do')}
          error={
            values.overrideCapability && values.strictCapabilityMatch
              ? 'Not possible together with the exact match.'
              : undefined
          }
          hint="Uses all own address families."
        />
        {isNeighbor && (
          <CheckField
            {...check('strictCapabilityMatch', 'Only connect if the capabilities match exactly')}
          />
        )}
        <CheckField
          {...check('disableCapabilityNegotiation', "Don't negotiate capabilities")}
          hint="For very old neighbors. Only IPv4 routes work then."
        />
      </OptionGroup>

      <OptionGroup legend="Path attributes" keys={['discardAttributes', 'withdrawAttribute']} {...groupOf}>
        <ListField
          label="Drop these attributes"
          placeholder="26, 128"
          value={values.discardAttributes}
          onChange={(discardAttributes) => update({ discardAttributes })}
          check={(value) => numberError(value, 1, 255)}
          hint="Numbers of attributes that are removed from received routes, for example if they cause trouble."
        />
        <TextField
          label="Drop routes with this attribute"
          inputMode="numeric"
          {...text('withdrawAttribute', 'none')}
          error={numberError(values.withdrawAttribute, 1, 255)}
          hint="Treats a route with it as if the neighbor had taken it back."
        />
      </OptionGroup>
    </>
  )
}
