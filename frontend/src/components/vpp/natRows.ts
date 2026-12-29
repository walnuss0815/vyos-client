import { numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber } from '../../lib/ruleNumbers'
import { compareNumbers } from '../../lib/sortable'
import type { Column } from '../DataTable'

/** The number of a rule as its name in an EntryDrawer. */
export const ruleNumberProps = (rows: Queued<{ name: string }>[]) => ({
  nameLabel: 'Rule number',
  rows,
  checkName: (name: string) => numberError(name, 1, 4_294_967_295),
})

export const nextNumber = (rows: Queued<{ name: string }>[]) =>
  nextRuleNumber(rows.map(({ name, queued }) => ({ number: name, queued })))

export const numberColumn = <T extends { name: string }>(): Column<T> => ({
  label: 'Rule',
  render: ({ name }) => name,
  compare: (a, b) => compareNumbers(Number(a.name), Number(b.name)),
  mono: true,
})

export const PROTOCOLS = { options: ['tcp', 'udp', 'icmp'], empty: 'All (TCP, UDP, ICMP)', labels: { all: 'All' } }

export const withPort = (address: string, port: string) => (port ? `${address}:${port}` : address)
