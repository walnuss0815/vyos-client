import { Badge, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { bondMemberState, bondState, type BondMemberState, type BondState } from '../../lib/interfaceState'
import { compareNames } from '../../lib/sortable'
import type { NetworkInterface } from '../../lib/vyosApi'
import InfoTooltip from '../InfoTooltip'

interface Label {
  label: string
  color: string
  help?: string
}

const BOND_STATES: Record<BondState, Label> = {
  working: { label: 'Working', color: 'green' },
  partly: { label: 'Partly working', color: 'yellow' },
  noPartner: { label: 'No partner', color: 'yellow' },
  down: { label: 'Down', color: 'red' },
}

const BOND_MEMBER_STATES: Record<BondMemberState, Label> = {
  active: { label: 'Active', color: 'green' },
  waiting: { label: 'Waiting', color: 'gray', help: 'Takes over when the active member fails.' },
  down: { label: 'Down', color: 'red' },
  noPartner: {
    label: 'No partner',
    color: 'yellow',
    help: 'The link is up, but the other end does not answer with LACP. Check that its port belongs to a bond with LACP too.',
  },
  unused: {
    label: 'Not used',
    color: 'yellow',
    help: 'The other end belongs to a different bond than that of the active members.',
  },
  negotiating: { label: 'Negotiating', color: 'gray' },
  checking: { label: 'Checking', color: 'gray' },
  disabled: { label: 'Disabled', color: 'gray' },
  unknown: { label: 'Unknown', color: 'gray' },
}

const BRIDGE_PORT_STATES: Record<string, Label> = {
  forwarding: { label: 'Forwarding', color: 'green' },
  blocking: {
    label: 'Blocking',
    color: 'gray',
    help: 'There is another path to the same network. Spanning tree keeps this one in reserve to prevent a loop.',
  },
  listening: { label: 'Listening', color: 'gray', help: 'Starts to forward within 30 seconds.' },
  learning: { label: 'Learning', color: 'gray', help: 'Starts to forward within 30 seconds.' },
  disabled: { label: 'No link', color: 'gray' },
}

interface LiveProps {
  /** The name of an interface that can be a bond or a bridge. */
  name: string
  /** All interfaces on the router, once they are loaded. */
  interfaces?: NetworkInterface[]
}

const bondMembers = (name: string, interfaces: NetworkInterface[]) =>
  interfaces.filter(({ bondPort }) => bondPort?.bond === name).sort((a, b) => compareNames(a.name, b.name))

/** The state of a bond as a whole. Shows nothing for other interfaces. */
export function BondBadge({ name, interfaces = [] }: LiveProps) {
  const iface = interfaces.find((other) => other.name === name)
  if (!iface?.bond) return null
  const { mode } = iface.bond
  const state = bondState(
    iface,
    bondMembers(name, interfaces).map((member) => bondMemberState(mode, member)),
  )
  return state && <Badge color={BOND_STATES[state].color}>{BOND_STATES[state].label}</Badge>
}

/** The state of each member of a bond or a bridge. Shows nothing for other
 * interfaces. */
export function MemberStates({ name, interfaces = [] }: LiveProps) {
  const iface = interfaces.find((other) => other.name === name)

  if (iface?.bond) {
    const { mode } = iface.bond
    return (
      <Members>
        {bondMembers(name, interfaces).map((member) => {
          const failures = member.bondPort?.failures ?? 0
          return (
            <Member
              key={member.name}
              name={member.name}
              {...BOND_MEMBER_STATES[bondMemberState(mode, member)]}
              detail={failures > 0 && `failed ${failures === 1 ? 'once' : `${failures} times`}`}
            />
          )
        })}
      </Members>
    )
  }
  if (iface?.bridge) {
    const { stp, root } = iface.bridge
    return (
      <>
        <Members>
          {interfaces
            .filter(({ bridgePort }) => bridgePort?.bridge === name)
            .sort((a, b) => compareNames(a.name, b.name))
            .map((member) => (
              <Member
                key={member.name}
                name={member.name}
                {...(member.adminState === 'down'
                  ? BOND_MEMBER_STATES.disabled
                  : (BRIDGE_PORT_STATES[member.bridgePort?.state ?? ''] ?? BOND_MEMBER_STATES.unknown))}
              />
            ))}
        </Members>
        {stp && (
          <span className="mt-1 block">
            {root ? 'This router is the root bridge.' : 'Another device is the root bridge.'}
          </span>
        )}
      </>
    )
  }
  return null
}

// The card shows this inside a <p>, so everything has to be a <span>.

function Members({ children }: { children: ReactNode[] }) {
  return children.length > 0 && <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{children}</span>
}

function Member({ name, label, color, help, detail }: Label & { name: string; detail?: string | false }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Text span inherit ff="monospace">
        {name}
      </Text>
      <Badge component="span" color={color}>
        {label}
      </Badge>
      {help && <InfoTooltip text={help} />}
      {detail}
    </span>
  )
}
