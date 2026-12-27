import { Table } from '@mantine/core'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import SortableHeader from './SortableHeader'

describe('SortableHeader', () => {
  it('renders the label and calls onClick when clicked', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <Table>
        <Table.Thead>
          <Table.Tr>
            <SortableHeader label="Name" active={false} direction="asc" onClick={onClick} />
          </Table.Tr>
        </Table.Thead>
      </Table>,
    )
    await user.click(screen.getByRole('button', { name: 'Name' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('marks the column as aria-sort="none" when inactive', () => {
    renderWithProviders(
      <Table>
        <Table.Thead>
          <Table.Tr>
            <SortableHeader label="Name" active={false} direction="asc" onClick={() => {}} />
          </Table.Tr>
        </Table.Thead>
      </Table>,
    )
    expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', 'none')
  })

  it('marks the column as aria-sort="ascending" when active and ascending', () => {
    renderWithProviders(
      <Table>
        <Table.Thead>
          <Table.Tr>
            <SortableHeader label="Name" active direction="asc" onClick={() => {}} />
          </Table.Tr>
        </Table.Thead>
      </Table>,
    )
    expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', 'ascending')
  })

  it('marks the column as aria-sort="descending" when active and descending', () => {
    renderWithProviders(
      <Table>
        <Table.Thead>
          <Table.Tr>
            <SortableHeader label="Name" active direction="desc" onClick={() => {}} />
          </Table.Tr>
        </Table.Thead>
      </Table>,
    )
    expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', 'descending')
  })
})
