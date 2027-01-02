import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpClassesPage from './DhcpClassesPage'

const PATH = ['service', 'dhcp-server', 'client-class']
const DHCP = {
  'client-class': {
    PHONES: { 'vendor-class-id': { substring: { value: 'yealink' } }, hostname: { value: 'desk' } },
    UEFI: { 'vendor-class-id': { value: 'PXE' }, option: { 'bootfile-name': 'ipxe.efi' } },
  },
  'shared-network-name': {
    LAN: { subnet: { '192.0.2.0/24': { 'client-class': 'PHONES', range: { 0: { 'client-class': 'PHONES' } } } } },
  },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (dhcp?: unknown) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'dhcp-server': dhcp } })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(DHCP)
})

describe('DhcpClassesPage', () => {
  it('lists the classes with what is only for them', async () => {
    renderWithProviders(<DhcpClassesPage />)
    expect(
      await screen.findByRole('row', {
        name: /PHONES vendor class contains yealink and host name is desk subnet 192.0.2.0\/24, range 0 of 192.0.2.0\/24/,
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /UEFI vendor class is PXE ipxe.efi/ })).toBeInTheDocument()
  })

  it('leads to the networks if the server is off', async () => {
    load()
    renderWithProviders(<DhcpClassesPage />)
    expect(await screen.findByRole('link', { name: 'Switch it on' })).toHaveAttribute('href', '/service/dhcp-server/networks')
    expect(screen.queryByRole('button', { name: 'Add client class' })).not.toBeInTheDocument()
  })

  it('adds a class with a boot file, and checks its conditions', async () => {
    renderWithProviders(<DhcpClassesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Add client class' }))
    await fill(field('Name'), 'BIOS')
    await click('Queue changes')
    expect(field('Vendor class contains')).toHaveAccessibleDescription('Enter what the devices have in common.')
    await fill(field('Vendor class contains'), 'PXEClient:Arch:00000')
    await fill(field('Vendor class is exactly'), 'PXE')
    expect(field('Vendor class is exactly')).toHaveAccessibleDescription('Enter only one of the two.')
    await fill(field('Vendor class is exactly'), '')
    await click('Network boot (PXE)')
    await fill(field('Boot server'), 'boot.example.com')
    expect(field('Boot server')).toHaveAccessibleDescription(/Enter an address/)
    await fill(field('Boot server'), '192.0.2.5')
    await fill(field('Boot file'), 'undionly.kpxe')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'BIOS', 'option', 'bootfile-server'], value: '192.0.2.5' },
      { op: 'set', path: [...PATH, 'BIOS', 'option', 'bootfile-name'], value: 'undionly.kpxe' },
      { op: 'set', path: [...PATH, 'BIOS', 'vendor-class-id', 'substring', 'value'], value: 'PXEClient:Arch:00000' },
    ])
  })

  it('asks before it disables a class that a subnet or range needs', async () => {
    renderWithProviders(<DhcpClassesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Disable client class UEFI' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await click('Disable client class PHONES')
    expect(screen.getByRole('dialog', { name: /Disable client class PHONES\?/ })).toHaveTextContent(
      'subnet 192.0.2.0/24, range 0 of 192.0.2.0/24 only give addresses to devices of this class',
    )
    await click('Disable')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'UEFI', 'disable'] },
      { op: 'set', path: [...PATH, 'PHONES', 'disable'] },
    ])
  })

  it('says why VyOS rejects the deletion of a class that is in use', async () => {
    renderWithProviders(<DhcpClassesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete client class UEFI' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await click('Delete client class PHONES')
    expect(screen.getByText(/Subnet 192.0.2.0\/24 is for the client class PHONES, which doesn't exist/)).toBeInTheDocument()
  })
})
