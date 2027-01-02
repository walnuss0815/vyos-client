import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useIsSince } from '../../hooks/useIsSince'
import { useOps } from '../../hooks/useOps'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { useRoutesAdvice } from '../../hooks/useRoutesAdvice'
import {
  bgpPeerFamilyPath,
  bgpPeerPath,
  bgpPeerToOps,
  blankBgpPeer,
  canBeReflectorClient,
  inVrf,
  isInternalAs,
  isShutDown,
  neighborNameError,
  PEER_FAMILIES,
  peerPasswordError,
  RARE_BGP_FAMILIES,
  remoteAsError,
  restartsSession,
  LABELED_COUNTERPART,
  sessionEnds,
  unfilteredFamilies,
  vrfOf,
  type Bgp,
  type BgpPeer,
  type BgpPeerFamily,
  type BgpPeerFamilyInfo,
  type BgpPeerFamilyKey,
  type BgpPeerKind,
  type BgpPeerValues,
} from '../../lib/bgpForm'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries } from '../../lib/formFields'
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
  /** The neighbors in the group that is edited. */
  members?: BgpPeer[]
  /** Whether a listen range uses the group that is edited. */
  hasListenRange?: boolean
  bgp: Bgp
  onClose: () => void
}

export default function BgpPeerForm({
  root,
  kind,
  noun,
  peer,
  peers,
  peerGroups,
  members = [],
  hasListenRange,
  bgp,
  onClose,
}: BgpPeerFormProps) {
  const [nameInput, setNameInput] = useState(peer?.name ?? '')
  const [values, setValues] = useState<BgpPeerValues>(peer ?? blankBgpPeer())
  const interfaceNames = useInterfaceNames()
  const advice = useRoutesAdvice(root)

  /** The rare families that were added in this form. */
  const [added, setAdded] = useState<BgpPeerFamilyKey[]>([])

  const isNeighbor = kind === 'neighbor'
  const name = nameInput.trim()
  const { ops, hasField } = useOps(
    () => bgpPeerToOps(root, kind, name, peer, values),
    (clean) => setValues((v) => clean(v, peer)),
  )
  const { has } = useRouterOptions()
  const familyPath = (family: BgpPeerFamilyInfo, key?: keyof BgpPeerFamily) =>
    bgpPeerFamilyPath(bgpPeerPath(root, kind, name), family, key)
  const canDetectAs = useIsSince(2026, 3)
  const groupNamed = (groupName?: string) => peerGroups.find((other) => other.name === groupName)
  const group = groupNamed(values.peerGroup)
  const usesFamily = ({ key }: BgpPeerFamilyInfo) => values[key].active || !!group?.[key].active
  const isShown = (family: BgpPeerFamilyInfo) =>
    !RARE_BGP_FAMILIES.includes(family) || usesFamily(family) || !!peer?.[family.key].active || added.includes(family.key)
  const otherFamilies = RARE_BGP_FAMILIES.filter(
    (family) =>
      !isShown(family) && (family.inVrf || !vrfOf(root)) && (family.inGroup || isNeighbor) && has(familyPath(family)),
  )
  const remoteAs = values.remoteAs.trim() || group?.remoteAs || ''
  const internal = isInternalAs(remoteAs, bgp.systemAs)
  const canReflect = canBeReflectorClient(remoteAs, bgp.systemAs)

  const update = (changed: Partial<BgpPeerValues>) => setValues((v) => ({ ...v, ...changed }))

  const field = fieldOf<BgpPeerValues>({ values, update: (key, value) => update({ [key]: value }), hasField })

  function nameError(submitted: boolean) {
    if (peer || (!submitted && !name)) return
    if (!name && isNeighbor) return 'Enter an address or an interface.'
    if (!isNeighbor && name && !/^[-_a-zA-Z0-9]+$/.test(name)) return 'Use only letters, digits, "-" and "_".'
    return (isNeighbor && neighborNameError(name)) || newNameError(name, peers)
  }

  function asError(submitted: boolean) {
    const own = values.remoteAs.trim()
    if (own && group?.remoteAs) return `Leave this empty: ${group.name} already has remote AS ${group.remoteAs}.`
    if (submitted && isNeighbor && !own && !group?.remoteAs) {
      return group ? `Enter the remote AS. ${group.name} has none either.` : 'Enter the remote AS.'
    }
    const withOwnAs = members.filter((member) => member.remoteAs)
    if (own && withOwnAs.length > 0) {
      return `Leave this empty, or first take these neighbors with a remote AS of their own out of the group: ${namesOf(withOwnAs)}.`
    }
    const users = [namesOf(members.filter((member) => !member.remoteAs)), hasListenRange && 'a listen range']
    if (!own && users.some(Boolean)) return `Enter the remote AS. It is needed by ${users.filter(Boolean).join(', ')}.`
    return remoteAsError(own)
  }

  function groupError() {
    if (canReflect || !group || !PEER_FAMILIES.some(({ key }) => group[key].routeReflectorClient)) return
    return `${group.name} makes its neighbors route reflector clients. That is only possible in your own AS.`
  }

  function reflectorError() {
    if (!canReflect) return `Only possible for ${isNeighbor ? 'a neighbor' : 'neighbors'} in your own AS.`
    const others = members.filter((member) => !canBeReflectorClient(member.remoteAs, bgp.systemAs))
    if (others.length > 0) return `Only possible for neighbors in your own AS, unlike ${namesOf(others)}.`
  }

  function addFamily(key: BgpPeerFamilyKey) {
    setAdded((keys) => [...keys, key])
    update({ [key]: { ...values[key], active: true } })
  }

  function labelError(key: BgpPeerFamilyKey) {
    const other = LABELED_COUNTERPART[key]
    if (!other || !values[key].active) return
    const isLabeled = RARE_BGP_FAMILIES.some((family) => family.key === key)
    if (values[other].active) {
      // One of the two says it.
      return isLabeled ? 'Not possible together with the same routes without labels. Switch those off.' : undefined
    }
    const kind = `the same routes ${isLabeled ? 'without' : 'with'} labels`
    if (group?.[other].active) return `Not possible, because ${group.name} has ${kind}.`
    const users = members.filter((member) => member[other].active)
    if (users.length > 0) return `Not possible as long as these neighbors have ${kind}: ${namesOf(users)}.`
  }

  function familyErrors({ key }: BgpPeerFamilyInfo) {
    const family: BgpPeerFamily = values[key]
    const internalError = internal ? `Not possible for ${isNeighbor ? 'a neighbor' : 'neighbors'} in your own AS.` : undefined
    return {
      active: labelError(key),
      reflectorClient: family.routeReflectorClient ? reflectorError() : undefined,
      removePrivateAs: family.removePrivateAs ? internalError : undefined,
      asOverride: family.asOverride ? internalError : undefined,
      addpathPerAs:
        family.addpathPerAs && !bgp.deterministicMed
          ? 'Switch on "Compare the MED of each AS on its own" in the settings first.'
          : undefined,
    }
  }

  function warning() {
    if (!peer || peer.queued === 'new') return
    if (isShutDown(values, group) && !isShutDown(peer, groupNamed(peer.peerGroup))) {
      return isNeighbor
        ? sessionEnds(advice)
        : `This ends the sessions of all neighbors in the group, and their routes are gone${advice}`
    }
    if (restartsSession(peer, values, group)) {
      return `This restarts ${isNeighbor ? 'the session' : 'the sessions of the group'}. Its routes are gone until the session is up again${advice}`
    }
  }

  return (
    <FormDrawer
      title={(peer ? `Edit ${noun} ${name}` : `Add ${noun}`) + inVrf(root)}
      dirty={peer ? ops.length > 0 : name !== '' || ops.length > 1}
      danger
      warning={warning()}
      onSubmit={() => queueChanges(ops, { kind: peer ? 'changed' : 'new', text: `BGP ${noun} ${name}${inVrf(root)}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {isNeighbor ? (
            <SuggestField
              label="Address or interface"
              required={!peer}
              data-autofocus={peer ? undefined : true}
              locked={!!peer}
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
              locked={!!peer}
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
              suggestions={['external', 'internal', ...(canDetectAs ? ['auto'] : [])]}
              {...field('remoteAs')}
              error={asError(submitted)}
              hint={`The number of the neighbor's network. External accepts any other than your own, internal only your own${canDetectAs ? ', and auto takes what the neighbor says' : ''}.`}
            />
            {isNeighbor && (
              <SelectField
                label="Peer group"
                options={keptEntries(peerGroups).map((other) => other.name)}
                empty="None"
                {...field('peerGroup')}
                error={groupError()}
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
            error={peerPasswordError(values.password ?? '')}
            hint="The same on both sides. It protects the session against forged packets."
          />

          {!PEER_FAMILIES.some(usesFamily) && (
            <Alert color="yellow" py="xs">
              No IPv4 or IPv6 routes are exchanged as long as neither of them is switched on
              {isNeighbor ? ', here or in the peer group.' : ', here or for the neighbor.'}
            </Alert>
          )}
          {PEER_FAMILIES.filter(isShown).map((family) => (
            <BgpPeerFamilyFields
              key={family.key}
              family={family}
              hasOption={(key) => has(familyPath(family, key))}
              group={group?.[family.key]}
              {...field(family.key)}
              errors={familyErrors(family)}
            />
          ))}
          {otherFamilies.length > 0 && (
            <SelectField
              label="Add other routes"
              options={otherFamilies.map(({ key }) => key)}
              labels={Object.fromEntries(otherFamilies.map(({ key, label }) => [key, label]))}
              empty="None"
              value=""
              onChange={(key) => key && addFamily(key as BgpPeerFamilyKey)}
              hint="For data centers and providers: EVPN, VPNs, flowspec and others. Most networks only need IPv4 and IPv6."
            />
          )}
          {internal === false && <UnfilteredNote peer={values} group={group} requiresPolicy={bgp.requiresPolicy} />}

          <BgpPeerOptions
            kind={kind}
            name={name}
            values={values}
            update={update}
            group={group}
            systemAs={bgp.systemAs}
            hasField={hasField}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

const namesOf = (peers: BgpPeer[]) => peers.map(({ name }) => name).join(', ')

interface UnfilteredNoteProps {
  peer: BgpPeerValues
  group?: BgpPeer
  requiresPolicy: boolean
}

/** What happens to routes from and to another AS without a filter. */
function UnfilteredNote({ peer, group, requiresPolicy }: UnfilteredNoteProps) {
  const families = unfilteredFamilies(peer, group, requiresPolicy)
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
