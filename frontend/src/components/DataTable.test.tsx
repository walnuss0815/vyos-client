import { act, screen, within } from '@testing-library/react'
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

const table = (props: Partial<React.ComponentProps<typeof DataTable<Host>>> = {}) => (
  <DataTable rows={hosts} rowKey={(h) => h.name} columns={columns} empty="No hosts yet." {...props} />
)

function renderTable(props: Partial<React.ComponentProps<typeof DataTable<Host>>> = {}) {
  return renderWithProviders(table(props))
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
  vi.unstubAllGlobals()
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

  // jsdom has no layout: the frame is as wide as the test says, and the
  // columns, the compact layout and wrapping names need the widths it gives.
  // The hidden copy (inert) that measures the columns is not what the user sees.
  let clientWidth = 0
  let resized: () => void = () => {}
  const seen = (selector: string) => [...document.querySelectorAll(selector)].filter((e) => !e.closest('[inert]'))
  function frameSize(needs: { columns: number | (() => number); compact: number }, width: number) {
    clientWidth = width
    const columnsNeed = () => (typeof needs.columns === 'function' ? needs.columns() : needs.columns)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => clientWidth)
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(() =>
      seen('th').some((th) => th.textContent?.startsWith('Port'))
        ? columnsNeed()
        : seen('td span[style*="nowrap"]').length > 0
          ? needs.compact
          : clientWidth,
    )
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const buttons = this.matches('tbody td > div') ? this.querySelectorAll('button').length * 30 : 0
      return { width: this.closest('[inert]') ? columnsNeed() : buttons } as DOMRect
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  }
  const narrowScreen = () => frameSize({ columns: 900, compact: 300 }, 600)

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

  it('keeps the columns if they fit, however narrow the screen is', () => {
    frameSize({ columns: 500, compact: 300 }, 500)
    renderTable()
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Name▲', 'Port', 'Protocol'])
  })

  it('never breaks a name, unless it alone is too wide', () => {
    narrowScreen()
    renderTable()
    expect(screen.getByText('web')).toHaveStyle({ whiteSpace: 'nowrap' })
  })

  it('keeps a gap between the parts of a name', () => {
    renderTable({ columns: [{ label: 'Name', render: (h) => [<b key="a">{h.name}</b>, <i key="b">!</i>] }] })
    expect(screen.getByText('web').parentElement).toHaveStyle({ display: 'flex', gap: '6px' })
  })

  it('lets names wrap if they alone are too wide', () => {
    frameSize({ columns: 900, compact: 700 }, 600)
    renderTable()
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
    expect(screen.getByText('web')).not.toHaveStyle({ whiteSpace: 'nowrap' })
  })

  it('goes back to columns once the frame is wide enough', async () => {
    narrowScreen()
    renderTable()
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)

    clientWidth = 899
    await act(async () => {
      resized()
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)

    // It fits exactly: nothing scrolls.
    clientWidth = 900
    act(() => resized())
    await vi.waitFor(() => expect(screen.getAllByRole('columnheader')).toHaveLength(3))
  })

  it('goes back to columns if the content gets narrower and the frame stays', () => {
    frameSize({ columns: () => seen('tbody tr').length * 300, compact: 300 }, 600)
    const { rerender } = renderTable()
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)

    rerender(table({ rows: hosts.slice(0, 2) }))
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)

    rerender(table({ rows: hosts }))
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
  })

  it('goes back to columns if only a button of the rows goes', () => {
    frameSize({ columns: () => 540 + seen('tbody button').length * 30, compact: 300 }, 600)
    const actions = (kinds: ('edit' | 'delete')[]) => (h: Host) =>
      kinds.map((kind) => <RowAction key={kind} kind={kind} target={h.name} onClick={() => {}} />)
    const { rerender } = renderTable({ rows: hosts.slice(0, 2), actions: actions(['edit', 'delete']) })
    expect(screen.queryByRole('columnheader', { name: /Port/ })).not.toBeInTheDocument()

    rerender(table({ rows: hosts.slice(0, 2), actions: actions(['edit']) }))
    expect(screen.getByRole('columnheader', { name: /Port/ })).toBeInTheDocument()
  })

  it('moves the focus to the name if sorting makes the header go', async () => {
    const user = userEvent.setup()
    // Sorted by the port, the rows need more room.
    frameSize(
      { columns: () => (seen('th[aria-sort="ascending"]')[0]?.textContent?.startsWith('Port') ? 900 : 500), compact: 300 },
      600,
    )
    renderTable()
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)

    screen.getByRole('button', { name: 'Port' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Name' })).toHaveFocus()

    // The name sorts again, and the columns are back.
    await user.keyboard('{Enter}')
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
  })

  it('keeps the details in place while it measures, with the focus and an open (i) in them', async () => {
    const user = userEvent.setup()
    narrowScreen()
    const inline = () => [
      columns[0],
      { ...columns[1], help: 'Where it listens.', render: (h: Host) => <a href={`#${h.name}`}>{h.port}</a> },
      columns[2],
    ]
    const { rerender } = renderTable({ columns: inline() })
    const link = screen.getByRole('link', { name: '8080' })
    link.focus()
    await user.hover(screen.getAllByRole('button', { name: 'Where it listens.' })[0])
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Where it listens.')

    // The page renders again: its columns and badges are new functions, and the
    // table has a different text, so it measures the columns in a hidden copy.
    rerender(table({ columns: inline(), badges: () => '!', rows: [...hosts, { name: 'cache', port: 6379 }] }))

    expect(screen.getByRole('link', { name: '8080' })).toBe(link)
    expect(link).toHaveFocus()
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    expect(document.querySelector('[inert]')).not.toBeInTheDocument()
  })

  it('moves the focus to the name if sorting leads to the wrapped layout in one step', async () => {
    const user = userEvent.setup()
    frameSize(
      { columns: () => (seen('th[aria-sort="ascending"]')[0]?.textContent?.startsWith('Port') ? 900 : 500), compact: 700 },
      600,
    )
    renderTable()
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)

    screen.getByRole('button', { name: 'Port' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
    expect(screen.getByText('web')).not.toHaveStyle({ whiteSpace: 'nowrap' })
    expect(screen.getByRole('button', { name: 'Name' })).toHaveFocus()
  })

  it('sees a width that changed before the observer reported it', () => {
    narrowScreen()
    const { rerender } = renderTable()
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)

    clientWidth = 900
    rerender(table())
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)

    // The report of the resize comes late, and finds nothing to do.
    act(() => resized())
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
  })

  describe('help for a column', () => {
    const withHelp: Column<Host>[] = [
      columns[0],
      { ...columns[1], help: 'Where it listens.' },
      { ...columns[2], help: 'What it speaks.' },
    ]

    it('shows an (i) beside the title and keeps sorting by keyboard', async () => {
      const user = userEvent.setup()
      renderTable({ columns: withHelp })

      expect(screen.getByRole('button', { name: 'Where it listens.' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'What it speaks.' })).toBeInTheDocument()
      expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Name▲', 'Port', 'Protocol'])

      screen.getByRole('button', { name: 'Port' }).focus()
      await user.keyboard('{Enter}')
      expect(names()).toEqual(['web', 'db', 'app'])
      expect(screen.getByRole('columnheader', { name: 'Port' })).toHaveAttribute('aria-sort', 'ascending')

      // Named by the label alone, in a browser too: the (i) is not part of it.
      for (const label of ['Port', 'Protocol']) {
        const header = screen.getByRole('columnheader', { name: label })
        const name = document.getElementById(header.getAttribute('aria-labelledby') ?? '')
        expect(name).toHaveTextContent(new RegExp(`^${label}$`))
      }
    })

    it('shows it beside the title in the compact layout', () => {
      narrowScreen()
      renderTable({ columns: withHelp })

      const [, row] = screen.getAllByRole('row')
      expect(within(row).getByRole('button', { name: 'Where it listens.' })).toBeInTheDocument()
      expect(within(row).getByRole('button', { name: 'What it speaks.' })).toBeInTheDocument()
      expect(names()[0]).toBe('appPort : 8080Protocol : tcp')
    })

    it('shows none if the column has no help', () => {
      renderTable()
      expect(screen.queryByRole('button', { name: /listens/ })).not.toBeInTheDocument()
    })
  })
})
