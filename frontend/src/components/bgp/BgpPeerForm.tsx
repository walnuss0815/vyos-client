import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import {
  BGP_FAMILIES,
  bgpPeerPath,
  bgpPeerToOps,
  blankBgpPeer,
  isInternalAs,
  remoteAsError,
  restartsSession,
  unfilteredFamilies,
  type Bgp,
  type BgpPeer,
  type BgpPeerFamily,
  type BgpPeerKind,
  type BgpPeerValues,
} from '../../lib/bgpForm'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import { keptEntries } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import BgpPeerFamilyFields from './BgpPeerFamilyFields'
import BgpPeerOptions from './BgpPeerOptions'

interface BgpPeerFormProps {
  root: string[]
  kind: BgpPeerKind
  noun: string
  /** undefined = adding a new one. */
  peer?: Queued<BgpPeer>
  /** All peers of the kind. */
  peers: Queued<BgpPeer>[]
  peerGroups: Queued<BgpPeer>[]
  bgp: Bgp
  onClose: () => void
}

export default function BgpPeerForm({ root, kind, noun, peer, peers, peerGroups, bgp, onClose }: BgpPeerFormProps) {
  const [nameInput, setNameInput] = useState(peer?.name ?? '')
  const [values, setValues] = useState<BgpPeerValues>(peer ?? blankBgpPeer())
  const interfaceNames = useInterfaceNames()

  const isNeighbor = kind === 'neighbor'
  const name = nameInput.trim()
  const ops = bgpPeerToOps(root, kind, name, peer, values)
  const group = peerGroups.find((other) => other.name === values.peerGroup)
  const hasFamily = BGP_FAMILIES.some(({ key }) => values[key].active || group?.[key].active)
  const internal = isInternalAs(values.remoteAs.trim() || group?.remoteAs || '', bgp.systemAs)

  const update = (changed: Partial<BgpPeerValues>) => setValues((v) => ({ ...v, ...changed }))

  function field<K extends keyof BgpPeerValues>(key: K) {
    return { value: values[key], onChange: (value: BgpPeerValues[K]) => update({ [key]: value }) }
  }

  function nameError(submitted: boolean) {
    if (peer || (!submitted && !name)) return
    if (!name && isNeighbor) return 'Enter an address or an interface.'
    if (!isNeighbor && name && !/^[-_a-zA-Z0-9]+$/.test(name)) return 'Use only letters, digits, "-" and "_".'
    return newNameError(name, peers)
  }

  function asError(submitted: boolean) {
    const own = values.remoteAs.trim()
    if (own && group?.remoteAs) return `Leave this empty: ${group.name} already has remote AS ${group.remoteAs}.`
    if (submitted && isNeighbor && !own && !group?.remoteAs) {
      return group ? `Enter the remote AS. ${group.name} has none either.` : 'Enter the remote AS.'
    }
    return remoteAsError(own)
  }

  function familyErrors(family: BgpPeerFamily, inherited?: BgpPeerFamily) {
    const reflects = family.routeReflectorClient || inherited?.routeReflectorClient
    return {
      reflectorClient:
        isNeighbor && reflects && internal === false ? 'Only possible for a neighbor in your own AS.' : undefined,
      addpathPerAs:
        family.addpathPerAs && !bgp.deterministicMed
          ? 'Switch on "Compare the MED of each AS on its own" in the settings first.'
          : undefined,
    }
  }

  return (
    <FormDrawer
      title={peer ? `Edit ${noun} ${name}` : `Add ${noun}`}
      dirty={peer ? ops.length > 0 : name !== '' || ops.length > 1}
      warning={
        peer && peer.queued !== 'new' && restartsSession(peer, values, group)
          ? `This restarts ${isNeighbor ? 'the session' : 'the sessions of the group'}. Its routes are gone until the session is up again. If you need them to reach this app, use Safe apply.`
          : undefined
      }
      onSubmit={() => queueChanges(ops, { kind: peer ? 'changed' : 'new', text: `BGP ${noun} ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {isNeighbor ? (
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
            {isNeighbor && (
              <SelectField
                label="Peer group"
                options={keptEntries(peerGroups).map((other) => other.name)}
                empty="None"
                {...field('peerGroup')}
              />
            )}
          </SimpleGrid>
          <TextField
            label="Description"
            placeholder={group?.description && `${group.description} (from the group)`}
            {...field('description')}
            error={descriptionError(values.description)}
          />
          <SecretField
            label="Password"
            placeholder={group?.hasPassword ? 'set in the group' : 'none'}
            {...field('password')}
            isSet={!!peer?.hasPassword}
            path={[...bgpPeerPath(root, kind, name), 'password']}
            error={values.password && /\s/.test(values.password) && "Can't contain spaces."}
            hint="The same on both sides. It protects the session against forged packets."
          />

          {!hasFamily && (
            <Alert color="yellow" py="xs">
              No routes are exchanged as long as neither IPv4 nor IPv6 routes are switched on
              {isNeighbor ? ', here or in the peer group.' : ', here or for the neighbor.'}
            </Alert>
          )}
          {BGP_FAMILIES.map((family) => (
            <BgpPeerFamilyFields
              key={family.key}
              family={family}
              group={group?.[family.key]}
              {...field(family.key)}
              errors={familyErrors(values[family.key], group?.[family.key])}
            />
          ))}
          {internal === false && <UnfilteredNote peer={values} group={group} requiresPolicy={bgp.requiresPolicy} />}

          <BgpPeerOptions
            kind={kind}
            name={name}
            values={values}
            update={update}
            group={group}
            systemAs={bgp.systemAs}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

interface UnfilteredNoteProps {
  peer: BgpPeerValues
  group?: BgpPeer
  requiresPolicy: boolean
}

/** What happens to routes from and to another AS without a filter. */
function UnfilteredNote({ peer, group, requiresPolicy }: UnfilteredNoteProps) {
  const families = unfilteredFamilies(peer, group)
  if (families.length === 0) return null
  const namesOf = (direction: 'in' | 'out') =>
    families
      .filter((family) => family[direction])
      .map(({ label }) => label)
      .join(' and ')
  const [received, announced] = [namesOf('in'), namesOf('out')]

  return (
    <Alert color="yellow" py="xs" title="Without a filter">
      {requiresPolicy ? (
        <>
          {received && <div>{received}: no received routes are accepted.</div>}
          {announced && <div>{announced}: nothing is announced.</div>}
          <div>The settings of BGP require a filter for neighbors in another AS.</div>
        </>
      ) : (
        <>
          {received && <div>{received}: this router accepts every route from the neighbor, also a default route.</div>}
          {announced && (
            <div>
              {announced}: the neighbor gets every BGP route of this router, also those from other neighbors. Its traffic
              to them can then go through your network.
            </div>
          )}
        </>
      )}
    </Alert>
  )
}
