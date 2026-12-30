import { ISIS_LEVEL_NAMES, type IsisInterface } from '../../lib/isisForm'
import { compareNames } from '../../lib/sortable'
import type { Column } from '../DataTable'

const NAME: Column<IsisInterface> = {
  label: 'Interface',
  render: ({ name }) => name,
  compare: (a, b) => compareNames(a.name, b.name),
  mono: true,
}
const METRIC: Column<IsisInterface> = { label: 'Metric', render: ({ metric }) => metric || '10' }
const PROTECTION: Column<IsisInterface> = {
  label: 'Protection',
  render: ({ authentication }) =>
    ({ md5: 'password as MD5', 'plaintext-password': 'password, not encrypted' })[authentication] ?? 'none',
}

export const ISIS_INTERFACE_COLUMNS: Record<'isis' | 'openfabric', Column<IsisInterface>[]> = {
  isis: [
    NAME,
    { label: 'Neighbors in', render: ({ circuitType }) => ISIS_LEVEL_NAMES[circuitType] ?? 'as in the settings' },
    METRIC,
    { label: 'Network type', render: ({ pointToPoint }) => (pointToPoint ? 'point-to-point' : 'default') },
    PROTECTION,
  ],
  openfabric: [
    NAME,
    { label: 'Routes for', render: ({ ipv4, ipv6 }) => [ipv4 && 'IPv4', ipv6 && 'IPv6'].filter(Boolean).join(', ') || 'none' },
    METRIC,
    PROTECTION,
  ],
}
