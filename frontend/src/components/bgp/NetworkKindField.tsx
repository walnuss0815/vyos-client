import { Alert } from '@mantine/core'
import type { ReactNode } from 'react'
import { useIsSince } from '../../hooks/useIsSince'
import { KIND_LABELS, type BgpNetworkKind } from '../../lib/bgpNetworkForm'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'

const NOTES: Partial<Record<BgpNetworkKind, string>> = {
  vpn: 'Goes directly to neighbors with VPN routes, with a fixed label. For the networks of a VRF, use the BGP of the VRF instead.',
}

/** What makes the kind do nothing or lose the network. */
const WARNINGS: Partial<Record<BgpNetworkKind, string>> = {
  'labeled-unicast':
    'Neighbors with labeled routes already get the normal networks. VyOS forgets the labeled ones when a session restarts, so a normal one is the better choice.',
  multicast: 'In our tests, VyOS accepted these networks, but did not announce them.',
}

interface NetworkKindFieldProps {
  value: BgpNetworkKind
  /** Without it, the kind can't be changed. */
  onChange?: (kind: BgpNetworkKind) => void
  /** The kinds that are possible. */
  kinds: readonly BgpNetworkKind[]
  error?: string
  children?: ReactNode
}

/** The rare address families that a network or summary can belong to. */
export default function NetworkKindField({ value, onChange, kinds, error, children }: NetworkKindFieldProps) {
  const isStuck = !useIsSince(2026, 2) && value === 'vpn'
  return (
    <OptionalFieldset legend="Another address family" empty={value === 'unicast'}>
      <SelectField
        label="Kind of routes"
        options={kinds.filter((kind) => kind !== 'unicast')}
        labels={KIND_LABELS}
        empty="Normal"
        value={value === 'unicast' ? '' : value}
        onChange={(kind) => onChange?.((kind || 'unicast') as BgpNetworkKind)}
        disabled={!onChange}
        error={error}
        hint={NOTES[value] ?? 'For the neighbors that exchange this kind of routes. Most networks only need the normal ones.'}
      />
      {WARNINGS[value] && (
        <Alert color="yellow" py="xs" mt="xs">
          {WARNINGS[value]}
        </Alert>
      )}
      {isStuck && (
        <Alert color="yellow" py="xs" mt="xs">
          This version of VyOS can only change or remove such a network together with all of BGP.
        </Alert>
      )}
      {children}
    </OptionalFieldset>
  )
}
