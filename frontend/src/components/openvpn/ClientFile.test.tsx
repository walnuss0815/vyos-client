import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it, vi } from 'vitest'
import { downloadTextFile } from '../../lib/downloadFile'
import OpenvpnPage from '../../pages/interfaces/OpenvpnPage'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { enterPassword, fill, renderWithProviders } from '../../test/testUtils'

vi.mock('../../lib/downloadFile')

const ALL = { openvpnClient: true, openvpnClientTlsKey: true, ipsecProfileIos: true, ipsecProfileWindows: true }
const CLIENTS = {
  certificates: [
    { name: 'alice' },
    { name: 'bob', problem: "The server doesn't accept the CA that has signed it." },
    { name: 'carol' },
  ],
}
let vtun0: Record<string, unknown>

function setUp({ generate = ALL as object | null, clients = CLIENTS as object } = {}) {
  server.use(
    http.get('/api/config/tree', () => HttpResponse.json({ data: { openvpn: { vtun0, vtun1: { mode: 'client' } } } })),
    http.get('/api/config/options', () => HttpResponse.json({ version: '1.5-rolling', options: {}, ...(generate && { generate }) })),
    http.get('/api/interfaces/openvpn/vtun0/client-certificates', () => HttpResponse.json(clients)),
  )
  return renderWithProviders(<OpenvpnPage />)
}

/** Answers the download and returns what was sent. */
function answerFile(answer: object, status = 200) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/interfaces/openvpn/vtun0/client-file', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(answer, { status })
    }),
  )
  return bodies
}

const BUTTON = { name: 'Create client file' }
const open = async () => userEvent.click(await screen.findByRole('button', BUTTON))

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(downloadTextFile).mockClear()
  usePendingChangesStore.setState({ changes: [] })
  vtun0 = { mode: 'server', server: { subnet: '10.8.0.0/24' }, tls: { certificate: 'vpn' }, 'local-host': '192.0.2.1' }
})

it('downloads the file for a client and keeps nothing of it', async () => {
  const bodies = answerFile({ fileName: 'carol.ovpn', content: 'c2VjcmV0' })
  const { queryClient } = setUp()
  await open()
  const certificate = await screen.findByRole('combobox', { name: 'Certificate of the client' })
  expect(screen.getByRole('option', { name: /^bob: The server doesn't accept/ })).toBeDisabled()
  const address = screen.getByRole('combobox', { name: 'Address of this router' })
  expect(address).toHaveValue('192.0.2.1')
  await userEvent.selectOptions(certificate, 'carol')
  await fill(address, 'vpn.example.com')
  await enterPassword()
  expect(await screen.findByText(/^Downloaded carol.ovpn. .*private key in plain text/)).toBeInTheDocument()
  expect(bodies).toEqual([{ certificate: 'carol', address: 'vpn.example.com', password: 'pw' }])
  expect(downloadTextFile).toHaveBeenCalledExactlyOnceWith('carol.ovpn', 'c2VjcmV0')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  const stored = JSON.stringify([{ ...sessionStorage }, { ...localStorage }, queryClient.getQueryCache().getAll()])
  expect(stored + document.body.textContent).not.toContain('c2VjcmV0')
})

it('asks for what is missing before it asks the backend', async () => {
  const bodies = answerFile({ error: 'Wrong password.' }, 403)
  setUp()
  await open()
  const address = await screen.findByRole('combobox', { name: 'Address of this router' })
  await enterPassword()
  expect(screen.getByText('Choose a certificate.')).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Certificate of the client' }), 'alice')
  await fill(address, 'a b')
  await enterPassword()
  expect(screen.getByText('Use only letters, digits, dots and -.')).toBeInTheDocument()
  await userEvent.clear(address)
  await enterPassword()
  expect(screen.getByText('Enter an address.')).toBeInTheDocument()
  expect(bodies).toEqual([])
  await fill(address, 'a.example')
  await enterPassword()
  expect(await screen.findByText('Wrong password.')).toBeInTheDocument()
  expect(downloadTextFile).not.toHaveBeenCalled()
})

it.each([
  ['the problem of the server', { problem: 'The server asks for codes.', certificates: [] }, /^The server asks for codes/],
  ['that no certificate fits', { certificates: [CLIENTS.certificates[1]] }, /^bob: The server doesn't accept/],
  ['that there is none', { certificates: [] }, /^There is no certificate for a client yet/],
])('says %s, without asking for the password', async (_, clients, text) => {
  setUp({ clients })
  await open()
  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(screen.queryByLabelText('Your login password')).not.toBeInTheDocument()
})

it('says what the file does not have', async () => {
  vtun0['openvpn-option'] = 'tun-mtu 1400'
  usePendingChangesStore.setState({
    changes: [{ id: 'x', op: { op: 'set', path: ['interfaces', 'openvpn', 'vtun0', 'description'], value: 'x' }, label: '' }],
  })
  setUp()
  await open()
  expect(await screen.findByLabelText('Your login password')).toHaveAccessibleDescription(/without your queued changes/)
  expect(screen.getByText(/raw options of vtun0/)).toBeInTheDocument()
})

it.each([
  ['the router lacks the command', { ...ALL, openvpnClient: false }, {}],
  ['the commands are not known', null, {}],
  ['VyOS leaves out the tls-crypt key', { ...ALL, openvpnClientTlsKey: false }, { 'crypt-key': 'k' }],
  ['VyOS leaves out the tls-auth key', { ...ALL, openvpnClientTlsKey: false }, { 'auth-key': 'k' }],
])('shows nothing of it if %s', async (_, generate, tls) => {
  vtun0.tls = { certificate: 'vpn', ...tls }
  setUp({ generate })
  await screen.findAllByRole('button', { name: 'Add client settings' })
  await waitFor(() => expect(screen.queryByLabelText('Loading')).not.toBeInTheDocument())
  expect(screen.queryByRole('button', BUTTON)).not.toBeInTheDocument()
})

it('offers it with a key if VyOS knows that, and without one otherwise', async () => {
  vtun0.tls = { certificate: 'vpn', 'crypt-key': 'k' }
  const { unmount } = setUp()
  expect(await screen.findByRole('button', BUTTON)).toBeInTheDocument()
  unmount()
  vtun0.tls = { certificate: 'vpn' }
  setUp({ generate: { ...ALL, openvpnClientTlsKey: false } })
  expect(await screen.findByRole('button', BUTTON)).toBeInTheDocument()
})

it('does not offer it for a server that is only in the queue', async () => {
  const path = ['interfaces', 'openvpn', 'vtun5']
  usePendingChangesStore.setState({
    changes: [{ id: 'x', op: { op: 'set', path: [...path, 'mode'], value: 'server' }, label: '' }],
  })
  setUp()
  await screen.findByRole('region', { name: 'Clients of vtun5' })
  expect(await screen.findAllByRole('button', BUTTON)).toHaveLength(1)
})

it('does not let the form change while a download runs, and shows the limit for commits as it is', async () => {
  let answer = () => {}
  server.use(
    http.post('/api/interfaces/openvpn/vtun0/client-file', async () => {
      await new Promise<void>((resolve) => (answer = resolve))
      return HttpResponse.json({ error: 'too many configuration changes in a short time' }, { status: 429 })
    }),
  )
  setUp()
  await open()
  const certificate = await screen.findByRole('combobox', { name: 'Certificate of the client' })
  await userEvent.selectOptions(certificate, 'carol')
  await enterPassword()
  expect(certificate.closest('[inert]')).not.toBeNull()
  await waitFor(() => {
    answer()
    expect(screen.getByText('too many configuration changes in a short time')).toBeInTheDocument()
  })
  expect(certificate.closest('[inert]')).toBeNull()
})

it.each(['Cancel', 'Download'])('returns the focus to its button after %s', async (how) => {
  answerFile({ fileName: 'carol.ovpn', content: 'x' })
  setUp()
  await open()
  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Certificate of the client' }), 'carol')
  if (how === 'Cancel') await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  else await enterPassword()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await waitFor(() => expect(screen.getByRole('button', BUTTON)).toHaveFocus())
})
