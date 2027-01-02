import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes, useParams } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseVrfs, vrfPath } from '../lib/interfaceParse'
import { queuedRows } from '../lib/queuedRows'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { renderWithProviders } from '../test/testUtils'
import EntryPage from './EntryPage'

const VRF = { name: { 'a/b': { table: '100' } } }

function VrfPage({ warning, locked }: { warning?: string; locked?: boolean }) {
  const { name = '' } = useParams()
  const changes = usePendingChangesStore((s) => s.changes)
  const vrfs = queuedRows({ root: ['vrf'], tree: VRF, changes, parse: parseVrfs, path: (vrf) => vrfPath(vrf.name) })
  return (
    <EntryPage
      back={{ to: '/vrfs', label: 'VRFs' }}
      kind="VRF"
      name={name}
      row={vrfs.find((vrf) => vrf.name === name)}
      path={vrfPath(name)}
      warning={warning}
      locked={locked}
      actions={<button>Ping</button>}
    >
      {(vrf) => <button>Edit table {vrf.table}</button>}
    </EntryPage>
  )
}

const open = (name: string, warning?: string, locked?: boolean) =>
  renderWithProviders(
    <Routes>
      <Route path="/vrfs" element={<Link to={`/vrfs/${encodeURIComponent('a/b')}`}>The list</Link>} />
      <Route path="/vrfs/:name" element={<VrfPage warning={warning} locked={locked} />} />
    </Routes>,
    { route: `/vrfs/${encodeURIComponent(name)}` },
  )
const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('EntryPage', () => {
  it('shows the entry and the way back', async () => {
    open('a/b')
    expect(screen.getByRole('heading', { name: 'a/b' })).toBeInTheDocument()
    expect(button('Edit table 100')).toBeEnabled()
    await userEvent.click(screen.getByRole('link', { name: 'VRFs' }))
    expect(screen.getByText('The list')).toBeInTheDocument()
  })

  it('goes back to the list when the entry is deleted, and offers only to restore it afterwards', async () => {
    open('a/b')
    await userEvent.click(button('Delete VRF a/b'))
    await userEvent.click(screen.getByText('The list'))

    expect(screen.getByText('To be deleted')).toBeInTheDocument()
    expect(button('Edit table 100')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Ping' })).not.toBeInTheDocument()

    await userEvent.click(button('Restore VRF a/b'))
    expect(button('Edit table 100')).toBeEnabled()
    expect(usePendingChangesStore.getState().changes).toEqual([])
  })

  it('asks first if there is a warning', async () => {
    open('a/b', 'You lose access.')
    await userEvent.click(button('Delete VRF a/b'))
    expect(screen.getByRole('dialog')).toHaveTextContent('You lose access.')
    expect(usePendingChangesStore.getState().changes).toEqual([])
    await userEvent.click(button('Delete'))
    expect(screen.getByText('The list')).toBeInTheDocument()
    expect(usePendingChangesStore.getState().changes).toHaveLength(1)
  })

  it("can't be deleted while the data for its question loads", async () => {
    open('a/b', 'You lose access.', true)
    expect(button('Delete VRF a/b')).toBeDisabled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows an entry that is only queued', async () => {
    queueChanges([{ op: 'set', path: vrfPath('red', 'table'), value: '200' }], { kind: 'new', text: 'VRF red' })
    open('red')
    expect(screen.getByText('New')).toBeInTheDocument()
    await userEvent.click(button('Delete VRF red'))
    expect(screen.getByText('The list')).toBeInTheDocument()
    expect(usePendingChangesStore.getState().changes).toEqual([])
  })

  it('says so if there is no such entry', () => {
    open('blue')
    expect(screen.getByText('There is no VRF blue.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'VRFs' })).toBeInTheDocument()
  })
})
