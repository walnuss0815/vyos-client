import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import {
  BGP_FAMILIES,
  bgpPeerPath,
  bgpPeerToOps,
  blankBgpPeer,
  isInterfaceNeighbor,
  remoteAsError,
  type BgpPeer,
  type BgpPeerFamily,
  type BgpPeerKind,
  type BgpPeerValues,
} from '../../lib/bgpForm'
import { descriptionError, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

interface BgpPeerFormProps {
  kind: BgpPeerKind
  noun: string
  /** undefined = adding a new one. */
  peer?: BgpPeer
  /** All peers of the kind. */
  peers: Queued<BgpPeer>[]
  peerGroups: Queued<BgpPeer>[]
  onClose: () => void
}

export default function BgpPeerForm({ kind, noun, peer, peers, peerGroups, onClose }: BgpPeerFormProps) {
  const [nameInput, setNameInput] = useState(peer?.name ?? '')
  const [values, setValues] = useState<BgpPeerValues>(peer ?? blankBgpPeer())
  const interfaceNames = useInterfaceNames()

  const name = nameInput.trim()
  const ops = bgpPeerToOps(kind, name, peer, values)
  const group = peerGroups.find((other) => other.name === values.peerGroup)
  const activeFamilies = BGP_FAMILIES.filter(({ key }) => values[key].active || group?.[key].active)

  function field<K extends keyof BgpPeerValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: BgpPeerValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function nameError(submitted: boolean) {
    if (peer || (!submitted && !name)) return
    if (!name && kind === 'neighbor') return 'Enter an address or an interface.'
    if (kind === 'peer-group' && name && !/^[-_a-zA-Z0-9]+$/.test(name)) return 'Use only letters, digits, "-" and "_".'
    return newNameError(name, peers)
  }

  function asError(submitted: boolean) {
    const own = values.remoteAs.trim()
    if (own && group?.remoteAs) return `Leave this empty: ${group.name} already has remote AS ${group.remoteAs}.`
    if (submitted && kind === 'neighbor' && !own && !group?.remoteAs) {
      return group ? `Enter the remote AS. ${group.name} has none either.` : 'Enter the remote AS.'
    }
    return remoteAsError(own)
  }

  function multihopError() {
    if (values.ebgpMultihop.trim() && isInterfaceNeighbor(kind, name)) return 'Not possible for a neighbor on an interface.'
    return numberError(values.ebgpMultihop, 1, 255)
  }

  return (
    <FormDrawer
      title={peer ? `Edit ${noun} ${name}` : `Add ${noun}`}
      dirty={peer ? ops.length > 0 : name !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: peer ? 'changed' : 'new', text: `BGP ${noun} ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {kind === 'neighbor' ? (
            <SuggestField
              label="Address or interface"
              required={!peer}
              data-autofocus={peer ? undefined : true}
              disabled={!!peer}
              placeholder="192.0.2.2"
              suggestions={interfaceNames}
              value={nameInput}
              onChange={setNameInput}
              error={nameError(submitted)}
              hint={peer ? undefined : 'Choose an interface to find the neighbor by its link-local IPv6 address.'}
            />
          ) : (
            <TextField
              label="Name"
              required={!peer}
              data-autofocus={peer ? undefined : true}
              disabled={!!peer}
              placeholder="UPSTREAM"
              value={nameInput}
              onChange={setNameInput}
              error={nameError(submitted)}
            />
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SuggestField
              label="Remote AS"
              data-autofocus={peer ? true : undefined}
              placeholder={group?.remoteAs ? `${group.remoteAs} (from the group)` : '64513'}
              suggestions={['external', 'internal', 'auto']}
              {...field('remoteAs')}
              error={asError(submitted)}
              hint="The number of the neighbor's network. External accepts any other than your own, internal only your own, and auto takes what the neighbor says."
            />
            {kind === 'neighbor' && (
              <SelectField
                label="Peer group"
                options={peerGroups.filter((other) => other.queued !== 'deleted').map((other) => other.name)}
                empty="None"
                {...field('peerGroup')}
              />
            )}
          </SimpleGrid>
          <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />

          <Fieldset legend="Session">
            <Stack gap="xs">
              <SecretField
                label="Password"
                placeholder="none"
                {...field('password')}
                isSet={!!peer?.hasPassword}
                path={[...bgpPeerPath(kind, name), 'password']}
                error={values.password && /\s/.test(values.password) && "Can't contain spaces."}
                hint="The same on both sides. It protects the session against forged packets."
              />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <InterfaceField
                  label="Update source"
                  placeholder="automatic"
                  {...field('updateSource')}
                  hint="The interface or local address that the session comes from, such as lo or dum0."
                />
                <TextField
                  label="Multihop TTL"
                  inputMode="numeric"
                  placeholder="none"
                  {...field('ebgpMultihop')}
                  error={multihopError()}
                  hint="For an external neighbor that isn't directly connected: how many hops away it can be."
                />
              </SimpleGrid>
              <CheckField label="Shut down" {...field('shutdown')} hint="Ends the session and keeps the settings." />
              <CheckField
                label="Passive"
                {...field('passive')}
                hint="Waits for the neighbor to connect instead of connecting to it."
              />
            </Stack>
          </Fieldset>

          {activeFamilies.length === 0 && (
            <Alert color="yellow" py="xs">
              No routes are exchanged as long as neither IPv4 nor IPv6 routes are switched on
              {kind === 'neighbor' ? ', here or in the peer group.' : ', here or for the neighbor.'}
            </Alert>
          )}
          {BGP_FAMILIES.map(({ key, label }) => (
            <FamilyFields key={key} label={label} inherited={!!group?.[key].active} {...field(key)} />
          ))}
        </Stack>
      )}
    </FormDrawer>
  )
}

interface FamilyFieldsProps {
  label: string
  /** Whether the peer group exchanges these routes already. */
  inherited: boolean
  value: BgpPeerFamily
  onChange: (value: BgpPeerFamily) => void
}

function FamilyFields({ label, inherited, value, onChange }: FamilyFieldsProps) {
  function field<K extends keyof BgpPeerFamily>(key: K) {
    return { value: value[key], onChange: (next: BgpPeerFamily[K]) => onChange({ ...value, [key]: next }) }
  }

  return (
    <Fieldset legend={`${label} routes`}>
      <Stack gap="xs">
        <CheckField
          label={inherited ? `Own settings for ${label} routes` : `Exchange ${label} routes`}
          {...field('active')}
          hint={
            inherited
              ? 'The peer group exchanges them already.'
              : 'Switching this off removes all options of these routes, also those that are only in the Config Tree.'
          }
        />
        {value.active && (
          <>
            <CheckField
              label="Next hop self"
              {...field('nexthopSelf')}
              hint="Announces this router as the next hop, for neighbors that can't reach the original one."
            />
            <CheckField
              label="Remove private AS numbers"
              {...field('removePrivateAs')}
              hint="From the AS path of the routes that this neighbor gets."
            />
            <CheckField
              label="Keep received routes"
              {...field('softReconfiguration')}
              hint="Soft reconfiguration: a changed route map applies without asking the neighbor again. Needs more memory."
            />
            <TextField
              label="Maximum prefixes"
              inputMode="numeric"
              placeholder="no limit"
              {...field('maximumPrefix')}
              error={numberError(value.maximumPrefix, 1, 4294967295)}
              hint="Ends the session if the neighbor announces more."
            />
          </>
        )}
      </Stack>
    </Fieldset>
  )
}
