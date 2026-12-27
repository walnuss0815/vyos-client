import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Route } from '../lib/vyosApi'
import { fill, renderWithProviders } from '../test/testUtils'
import RoutesTable from './RoutesTable'

const route = (prefix: string, options: Partial<Route> = {}): Route => ({
  prefix,
  protocol: 'static',
  selected: false,
  distance: 1,
  metric: 0,
  nexthops: [],
  ...options,
})

const cells = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    )
const prefixes = () => cells().map(([prefix]) => prefix)
const sortBy = (name: string) => userEvent.click(screen.getByRole('button', { name }))

describe('RoutesTable', () => {
  it('shows a route with its next hops', () => {
    renderWithProviders(
      <RoutesTable
        routes={[
          route('0.0.0.0/0', {
            selected: true,
            uptime: '1d02h34m',
            nexthops: [
              { ip: '203.0.113.1', interfaceName: 'eth0', active: true },
              { interfaceName: 'eth1', active: true, directlyConnected: true },
            ],
          }),
        ]}
      />,
    )
    expect(cells()).toEqual([
      ['0.0.0.0/0 *', 'static', '1/0', '203.0.113.1 via eth0directly connected via eth1', '1d02h34m'],
    ])
    expect(screen.getByRole('status')).toHaveTextContent(/^1 route$/)
  })

  it('says that there are no routes', () => {
    renderWithProviders(<RoutesTable routes={[]} />)
    expect(screen.getByText('No routes found.')).toBeInTheDocument()
  })

  it('sorts by protocol at first, and prefixes with the same protocol by number', async () => {
    renderWithProviders(
      <RoutesTable
        routes={[
          route('10.10.0.0/16', { distance: 5 }),
          route('10.9.0.0/16', { distance: 10 }),
          route('172.16.0.0/12', { protocol: 'connected', distance: 0 }),
          route('10.9.0.0/16', { distance: 20 }),
        ]}
      />,
    )
    expect(prefixes()).toEqual(['172.16.0.0/12', '10.9.0.0/16', '10.9.0.0/16', '10.10.0.0/16'])

    await sortBy('Prefix')
    expect(prefixes()).toEqual(['10.9.0.0/16', '10.9.0.0/16', '10.10.0.0/16', '172.16.0.0/12'])
    await sortBy('Distance/Metric')
    expect(cells().map((row) => row[2])).toEqual(['0/0', '5/0', '10/0', '20/0'])
    await sortBy('Distance/Metric')
    expect(cells().map((row) => row[2])).toEqual(['20/0', '10/0', '5/0', '0/0'])
  })

  it('sorts by how long routes are up', async () => {
    const uptimes = ['1d02h34m', '00:12:34', '3w2d05h', '23:00:00', '1y02w3d']
    renderWithProviders(<RoutesTable routes={uptimes.map((uptime, i) => route(`10.${i}.0.0/16`, { uptime }))} />)
    await sortBy('Uptime')
    expect(cells().map((row) => row[4])).toEqual(['00:12:34', '23:00:00', '1d02h34m', '3w2d05h', '1y02w3d'])
  })

  it('shows the first of very many routes, and finds the others', async () => {
    const routes = Array.from({ length: 20000 }, (_, i) =>
      route(`10.${i >> 8}.${i & 255}.0/24`, {
        protocol: 'bgp',
        nexthops: [{ ip: i === 19999 ? '192.0.2.77' : '192.0.2.1', interfaceName: 'eth0', active: true }],
      }),
    )
    renderWithProviders(<RoutesTable routes={routes} />)
    expect(prefixes()).toHaveLength(100)
    expect(screen.getByRole('status')).toHaveTextContent('20,000 routes, only the first 100 are shown.')

    await fill(screen.getByLabelText('Filter'), '192.0.2.77')
    expect(prefixes()).toEqual(['10.78.31.0/24'])
    expect(screen.getByRole('status')).toHaveTextContent(/^1 of 20,000 routes$/)

    await fill(screen.getByLabelText('Filter'), 'ospf')
    expect(screen.getByText('No route matches the filter.')).toBeInTheDocument()
  })
})
