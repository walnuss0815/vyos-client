import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it, vi } from 'vitest'
import { downloadTextFile } from '../../lib/downloadFile'
import IpsecRemoteAccessPage from '../../pages/vpn/IpsecRemoteAccessPage'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'

vi.mock('../../lib/downloadFile')

const NOTHING = { openvpnClient: false, openvpnClientTlsKey: false, ipsecProfileIos: false, ipsecProfileWindows: false }
const BOTH = { ...NOTHING, ipsecProfileIos: true, ipsecProfileWindows: true }
let authentication: Record<string, unknown>
/** What the backend says about the connection on the router. */
let info: { problems: object; windowsAddresses: string[] }

function setUp(generate: object | null = BOTH) {
  server.use(
    http.get('/api/config/tree', () =>
      HttpResponse.json({
        data: {
          ipsec: { 'remote-access': { connection: { staff: { 'ike-group': 'IKE', 'local-address': '192.0.2.1', authentication } } } },
        },
      }),
    ),
    http.get('/api/vpn/ipsec/profile/staff', () => HttpResponse.json(info)),
    http.get('/api/config/options', () => HttpResponse.json({ version: '1.5-rolling', options: {}, ...(generate && { generate }) })),
  )
  return renderWithProviders(<IpsecRemoteAccessPage />)
}

function answerProfile(answer: object, status = 200) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/vpn/ipsec/profile', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(answer, { status })
    }),
  )
  return bodies
}

const BUTTON = { name: 'Download profile for IPsec connection staff' }
const open = async () => userEvent.click(await screen.findByRole('button', BUTTON))
const download = async () => userEvent.click(await screen.findByRole('button', { name: 'Download' }))

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(downloadTextFile).mockClear()
  usePendingChangesStore.setState({ changes: [] })
  authentication = { 'local-id': 'vpn.example.com' }
  info = { problems: {}, windowsAddresses: ['*.example.com', 'vpn.example.com', 'my router'] }
})

it('downloads the profile for Apple devices and for Windows', async () => {
  const bodies = answerProfile({ fileName: 'staff.x', content: 'profile' })
  setUp()
  await open()
  const address = await screen.findByRole('combobox', { name: 'Address of this router' })
  expect(address).toHaveValue('vpn.example.com')
  await download()
  // Safari only offers to install it with this type.
  await waitFor(() =>
    expect(downloadTextFile).toHaveBeenLastCalledWith('staff.x', 'profile', 'application/x-apple-aspen-config'),
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  // The instructions are still needed after the download.
  expect(screen.getByRole('status')).toHaveTextContent(/^Downloaded staff.x. Open the file on the device/)
  await waitFor(() => expect(screen.getByRole('button', BUTTON)).toHaveFocus())

  await open()
  expect(screen.queryByText(/^Downloaded/)).not.toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('For'), 'windows')
  expect(screen.getByText(/PowerShell/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'PKI > Certificate Authorities' })).toHaveAttribute('href', '/pki/cas')
  await fill(screen.getByRole('combobox', { name: 'Address of this router' }), '192.0.2.7')
  await download()
  await waitFor(() => expect(downloadTextFile).toHaveBeenLastCalledWith('staff.x', 'profile', 'text/plain'))
  expect(screen.getByRole('status')).toHaveTextContent(/^Downloaded staff.x. Open PowerShell/)
  expect(screen.getByRole('link', { name: 'PKI > Certificate Authorities' })).toBeInTheDocument()
  expect(bodies).toEqual([
    { connection: 'staff', system: 'ios', address: 'vpn.example.com' },
    { connection: 'staff', system: 'windows', address: '192.0.2.7' },
  ])
})

it('suggests addresses that the system accepts', async () => {
  authentication = {}
  setUp()
  await open()
  const address = () => screen.getByRole('combobox', { name: 'Address of this router' })
  await screen.findByRole('button', { name: 'Download' })
  expect(address()).toHaveValue('192.0.2.1')
  await fill(address(), 'a.example')
  // Windows compares it with the certificate. A wildcard is no address.
  await userEvent.selectOptions(screen.getByLabelText('For'), 'windows')
  expect(address()).toHaveValue('vpn.example.com')
})

it('checks the address and shows what the backend says', async () => {
  const bodies = answerProfile({ error: 'Several of the IKE group IKE fit.' }, 409)
  setUp()
  await open()
  const address = await screen.findByRole('combobox', { name: 'Address of this router' })
  for (const [input, error] of [
    ['a b', 'Use only letters, digits, dots and -.'],
    ['', 'Enter an address.'],
  ]) {
    await userEvent.clear(address)
    if (input) await fill(address, input)
    await download()
    expect(screen.getByText(error)).toBeInTheDocument()
  }
  expect(bodies).toEqual([])
  await fill(address, 'a.example')
  await download()
  expect(await screen.findByText('Several of the IKE group IKE fit.')).toBeInTheDocument()
  expect(downloadTextFile).not.toHaveBeenCalled()
})

it('says why there is no profile for a system', async () => {
  info = { problems: { ios: 'The certificate is not for router.home.' }, windowsAddresses: ['vpn.example.com'] }
  setUp()
  await open()
  expect(await screen.findByRole('alert')).toHaveTextContent('The certificate is not for router.home.')
  expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('For'), 'windows')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
})

it('offers nothing if it cannot tell what the profile needs', async () => {
  setUp()
  server.use(http.get('/api/vpn/ipsec/profile/staff', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  await open()
  expect(await screen.findByText('Failed to load what the profile needs.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
})

it('only offers what the router can create', async () => {
  const { unmount } = setUp({ ...NOTHING, ipsecProfileWindows: true })
  await open()
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Windows'])
  unmount()
  for (const generate of [NOTHING, null]) {
    const { unmount } = setUp(generate)
    await screen.findByRole('button', { name: 'Edit IPsec connection staff' })
    expect(screen.queryByRole('button', BUTTON)).not.toBeInTheDocument()
    unmount()
  }
})

it('says that queued changes are missing, and has none for a new one', async () => {
  const path = (name: string) => ['vpn', 'ipsec', 'remote-access', 'connection', name]
  usePendingChangesStore.setState({
    changes: [
      { id: 'a', op: { op: 'set', path: [...path('staff'), 'authentication', 'client-mode'], value: 'x509' }, label: '' },
      { id: 'b', op: { op: 'set', path: [...path('new'), 'ike-group'], value: 'IKE' }, label: '' },
    ],
  })
  setUp()
  await open()
  expect(screen.getByText(/without your queued changes/)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /profile for IPsec connection new/, hidden: true })).not.toBeInTheDocument()
})

it('does not let the form change while a download runs', async () => {
  let answer = () => {}
  server.use(
    http.post('/api/vpn/ipsec/profile', async () => {
      await new Promise<void>((resolve) => (answer = resolve))
      return HttpResponse.json({ error: 'Several proposals fit.' }, { status: 409 })
    }),
  )
  setUp()
  await open()
  await screen.findByRole('button', { name: 'Download' })
  const fields = () => [screen.getByLabelText('For'), screen.getByRole('combobox', { name: 'Address of this router' })]
  await download()
  for (const field of fields()) expect(field).toBeDisabled()
  await waitFor(() => {
    answer()
    expect(screen.getByText('Several proposals fit.')).toBeInTheDocument()
  })
  for (const field of fields()) expect(field).toBeEnabled()
})
