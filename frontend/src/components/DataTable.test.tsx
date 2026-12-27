import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { compareNumbers, compareStrings } from '../lib/sortable'
import { renderWithProviders } from '../test/testUtils'
import DataTable, { type Column } from './DataTable'
import RowAction from './RowAction'

interface Host {
  name: string
  port: number
}

const hosts: Host[] = [
  { name: 'web', port: 80 },
  { name: 'app', port: 8080 },
  { name: 'db', port: 443 },
]

const columns: Column<Host>[] = [
  { label: 'Name', render: (h) => h.name, compare: (a, b) => compareStrings(a.name, b.name) },
  { label: 'Port', render: (h) => h.port, compare: (a, b) => compareNumbers(a.port, b.port) },
  { label: 'Protocol', render: () => 'tcp' },
]

function renderTable(props: Partial<React.ComponentProps<typeof DataTable<Host>>> = {}) {
  renderWithProviders(
    <DataTable rows={hosts} rowKey={(h) => h.name} columns={columns} empty="No hosts yet." {...props} />,
  )
}

const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)

it('marks rows that a queued change affects', () => {
  renderTable({
    rows: [{ ...hosts[0], queued: 'new' }, { ...hosts[1], queued: 'deleted' }, hosts[2]],
    badges: (h) => h.port === 8080 && 'Disabled',
  })
  expect(names()).toEqual(['appDisabledTo be deleted', 'db', 'webNew'])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('DataTable', () => {
  it('starts sorted by name and sorts by a column by keyboard', async () => {
    const user = userEvent.setup()
    renderTable()
    expect(names()).toEqual(['app', 'db', 'web'])
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'ascending')

    screen.getByRole('button', { name: 'Port' }).focus()
    await user.keyboard('{Enter}')
    expect(names()).toEqual(['web', 'db', 'app'])

    await user.keyboard('{Enter}')
    expect(names()).toEqual(['app', 'db', 'web'])
    expect(screen.getByRole('columnheader', { name: 'Port' })).toHaveAttribute('aria-sort', 'descending')
    expect(screen.queryByRole('button', { name: 'Protocol' })).not.toBeInTheDocument()
  })

  it('keeps the given order if the name is not sortable', () => {
    renderTable({ columns: [{ label: 'Name', render: (h) => h.name }] })
    expect(names()).toEqual(['web', 'app', 'db'])
  })

  it('gives every row its own actions', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    renderTable({
      actions: (h) => <RowAction kind="delete" target={`host ${h.name}`} onClick={() => onDelete(h.name)} />,
    })

    await user.click(screen.getByRole('button', { name: 'Delete host db' }))
    expect(onDelete).toHaveBeenCalledExactlyOnceWith('db')
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Delete')
  })

  it('shows the text and the add button if there are no rows', () => {
    renderTable({ rows: [], emptyAction: <button>Add host</button> })
    const cell = screen.getByRole('cell')
    expect(cell).toHaveTextContent('No hosts yet.')
    expect(within(cell).getByRole('button', { name: 'Add host' })).toBeInTheDocument()
  })

  function narrowScreen() {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({ matches: query.includes('max-width'), addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
    )
  }

  it('keeps fixed columns before the name on a narrow screen', () => {
    narrowScreen()
    renderTable({ columns: [{ label: '#', render: (h) => hosts.indexOf(h) + 1, fixed: true }, ...columns] })

    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['#', 'Name▲'])
    const [, row] = screen.getAllByRole('row')
    expect(within(row).getAllByRole('cell').map((td) => td.textContent)).toEqual(['2', 'appPort: 8080Protocol: tcp'])
  })

  it('moves the other columns below the name on a narrow screen', () => {
    narrowScreen()
    renderTable({ actions: (h) => <RowAction kind="edit" target={h.name} onClick={() => {}} /> })

    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Name▲', 'Actions'])
    expect(names()[0]).toBe('appPort: 8080Protocol: tcp')
    expect(screen.getByRole('button', { name: 'Edit app' })).toBeInTheDocument()
  })

  it('leaves out empty values on a narrow screen', () => {
    narrowScreen()
    renderTable({ columns: [...columns, { label: 'Note', render: () => '' }, { label: 'Hits', render: () => 0 }] })
    expect(names()[0]).toBe('appPort: 8080Protocol: tcpHits: 0')
  })
})
