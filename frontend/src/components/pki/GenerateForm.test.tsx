import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import CAsPage from '../../pages/pki/CAsPage'
import CertificatesPage from '../../pages/pki/CertificatesPage'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'

const KEY = { private: { key: '••••••••' } }
const PKI = {
  ca: {
    root: { certificate: 'MIIBroot', ...KEY, crl: ['MIICold', 'MIICother'] },
    sub: { certificate: 'MIIBsub', ...KEY },
    locked: { certificate: 'MIIBlocked', ...KEY },
  },
  certificate: { web: { certificate: 'MIIBweb' } },
}
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
const EXPIRY = {
  certificates: [],
  cas: [
    { name: 'root', notAfter: inDays(100), signsCAs: true },
    { name: 'sub', notAfter: inDays(1000) },
    { name: 'locked', notAfter: inDays(1000), cantSign: 'Its private key has a password.' },
  ],
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const names = () => screen.getByRole('combobox', { name: 'Alternative names' })
const signedBy = () => screen.getByRole('combobox', { name: 'Signed by' })
const option = (name: RegExp) => within(signedBy()).getByRole('option', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

let requests: unknown[] = []

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
  requests = []
  server.use(
    http.get('/api/config/tree', () => HttpResponse.json({ data: PKI })),
    http.get('/api/pki/expiry', () => HttpResponse.json(EXPIRY)),
    http.post('/api/pki/generate', async ({ request }) => {
      requests.push(await request.json())
      return HttpResponse.json({ certificate: 'MIIBnew=', privateKey: 'MIIEgenerated=' })
    }),
  )
})

async function open(page: 'CA' | 'certificate') {
  renderWithProviders(page === 'CA' ? <CAsPage /> : <CertificatesPage />)
  await userEvent.click(await screen.findByRole('button', { name: `Generate ${page}` }))
  await waitFor(() => expect(field('Name')).toHaveFocus())
}

describe('GenerateForm', () => {
  it('generates a server certificate and queues it like a pasted one, without the key in sessionStorage', async () => {
    await open('certificate')
    await waitFor(() => expect(option(/^root$/)).toBeEnabled())
    await fill(field('Name'), 'vpn')
    await userEvent.selectOptions(signedBy(), 'root')
    await fill(field('Common name'), 'vpn.example.com')
    // Browsers only look at the alternative names.
    expect(screen.getByText('vpn.example.com')).toBeInTheDocument()
    await userEvent.type(names(), '192.0.2.1{Enter}')
    await click('Queue changes')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(requests).toEqual([
      {
        kind: 'server',
        commonName: 'vpn.example.com',
        altNames: ['vpn.example.com', '192.0.2.1'],
        days: 398,
        keyType: 'ec-p256',
        signWith: 'root',
      },
    ])
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['pki', 'certificate', 'vpn', 'certificate'], value: 'MIIBnew=' },
      { op: 'set', path: ['pki', 'certificate', 'vpn', 'private', 'key'], value: 'MIIEgenerated=' },
    ])
    expect(JSON.stringify({ ...sessionStorage })).toContain('MIIBnew')
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('MIIEgenerated')
    expect(document.body.innerHTML).not.toContain('MIIEgenerated')
  })

  it('generates a self-signed client certificate', async () => {
    await open('certificate')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'For' }), 'client')
    await fill(field('Name'), 'phone')
    await fill(field('Common name'), 'Phone')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Key' }), 'rsa-4096')
    await click('Queue changes')
    await waitFor(() => expect(queuedOps()).toHaveLength(2))
    expect(requests).toEqual([
      { kind: 'client', commonName: 'Phone', altNames: [], days: 398, keyType: 'rsa-4096' },
    ])
  })

  it('generates a CA', async () => {
    await open('CA')
    await fill(field('Name'), 'home')
    await fill(field('Common name'), 'Home CA')
    await click('Queue changes')
    await waitFor(() => expect(queuedOps()).toHaveLength(2))
    expect(requests).toEqual([{ kind: 'ca', commonName: 'Home CA', altNames: [], days: 3650, keyType: 'ec-p256' }])
    expect(queuedOps()[0].path).toEqual(['pki', 'ca', 'home', 'certificate'])
  })

  it('offers only CAs that can sign, and says why the others can’t', async () => {
    queueChanges(
      [
        { op: 'set', path: ['pki', 'ca', 'fresh', 'certificate'], value: 'MIIB' },
        { op: 'set', path: ['pki', 'ca', 'fresh', 'private', 'key'], value: 'MIIE' },
      ],
      { kind: 'new', text: 'CA fresh' },
    )
    await open('CA')
    await waitFor(() => expect(option(/^root$/)).toBeEnabled())
    expect(option(/^locked: Its private key has a password\.$/)).toBeDisabled()
    expect(option(/^fresh: Only in the queue/)).toBeDisabled()
    expect(option(/^sub: .*no other CAs/)).toBeDisabled()
  })

  it('doesn’t offer a CA whose key is about to change', async () => {
    queueChanges([{ op: 'delete', path: ['pki', 'ca', 'root', 'private'] }], { kind: 'changed', text: 'CA root' })
    await open('certificate')
    await waitFor(() => expect(option(/^sub$/)).toBeEnabled())
    expect(option(/^root: .*queued changes/)).toBeDisabled()
  })

  it('warns about the expiry of the CA and about what browsers refuse', async () => {
    await open('certificate')
    await waitFor(() => expect(option(/^root$/)).toBeEnabled())
    await fill(field('Days'), '399')
    expect(screen.getByText(/browsers refuse/)).toBeInTheDocument()
    await userEvent.selectOptions(signedBy(), 'root')
    expect(screen.getByText(/^root expires on .* so this certificate will expire then too/)).toBeInTheDocument()
    await fill(field('Days'), '99')
    expect(screen.queryByText(/expires on/)).not.toBeInTheDocument()
  })

  it('checks the input', async () => {
    await open('certificate')
    await click('Queue changes')
    expect(field('Name')).toHaveAccessibleDescription('Enter a name.')
    expect(field('Common name')).toHaveAccessibleDescription('Enter a common name.')
    await fill(field('Name'), 'web')
    expect(field('Name')).toHaveAccessibleDescription('web already exists. Enter another one.')
    await fill(field('Common name'), 'ä'.repeat(33))
    expect(field('Common name')).toHaveAccessibleDescription(/^Enter at most/)
    for (const days of ['0', '36501', '1.5']) {
      await fill(field('Days'), days)
      expect(field('Days')).toHaveAccessibleDescription('Enter a number from 1 to 36500.')
    }
    await userEvent.clear(field('Days'))
    expect(field('Days')).toHaveAccessibleDescription(/^Enter a number/)
    for (const name of ['192.0.2.0/24', '192.0.2.300', 'a b', 'a.*.b', 'müller.example']) {
      await userEvent.type(names(), `${name}{Enter}`)
      expect(names()).toHaveAccessibleDescription(`${name}: Enter a name like vpn.example.com or an address.`)
      await click(`Remove ${name}`)
    }
    await userEvent.type(names(), '*.example.com{Enter}2001:db8::1{Enter}')
    expect(names()).not.toHaveAccessibleDescription()
    expect(requests).toEqual([])
  })

  it('shows an error of the backend and keeps the input', async () => {
    server.use(http.post('/api/pki/generate', () => HttpResponse.json({ error: 'It has expired.' }, { status: 409 })))
    await open('CA')
    await fill(field('Name'), 'home')
    await fill(field('Common name'), 'Home CA')
    await click('Queue changes')
    expect(await screen.findByRole('alert')).toHaveTextContent('It has expired.')
    expect(field('Name')).toHaveValue('home')
    expect(queuedOps()).toEqual([])
  })

  it.each(['Keep editing', 'Discard'])('holds an answer that arrives during the question, until %s', async (choice) => {
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => (answer = resolve))
    let answered = false
    server.use(
      http.post('/api/pki/generate', async () => {
        await waiting
        answered = true
        return HttpResponse.json({ certificate: 'MIIBnew=', privateKey: 'MIIEgenerated=' })
      }),
    )
    await open('CA')
    await fill(field('Name'), 'home')
    await fill(field('Common name'), 'Home CA')
    await click('Queue changes')
    await click('Cancel')
    answer()
    await waitFor(() => expect(answered).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(queuedOps()).toEqual([])
    await click(choice)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(queuedOps()).toHaveLength(choice === 'Discard' ? 0 : 2)
  })

  it('queues nothing after it was cancelled', async () => {
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.post('/api/pki/generate', async () => {
        await waiting
        return HttpResponse.json({ certificate: 'MIIBnew=', privateKey: 'MIIEgenerated=' })
      }),
    )
    await open('CA')
    await fill(field('Name'), 'home')
    await fill(field('Common name'), 'Home CA')
    await click('Queue changes')
    await click('Cancel')
    await click('Discard')
    answer()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(queuedOps()).toEqual([])
  })
})

describe('the revocation list of a CA', () => {
  const create = () => screen.getByRole('button', { name: 'Create from revoked certificates' })
  async function edit(name: string) {
    renderWithProviders(<CAsPage />)
    await userEvent.click(await screen.findByRole('button', { name: `Edit CA ${name}` }))
  }

  it('replaces the one of the same CA', async () => {
    server.use(
      http.post('/api/pki/crl', async ({ request }) => {
        requests.push(await request.json())
        return HttpResponse.json({ crl: 'MIICnew=', replaces: ['MIICold'] })
      }),
    )
    await edit('root')
    await waitFor(() => expect(create()).toBeEnabled())
    await userEvent.click(create())
    await screen.findByText(/^Created/)
    expect(create()).toHaveFocus()
    expect(create()).toHaveAttribute('aria-disabled', 'true')
    await click('Queue changes')
    expect(requests).toEqual([{ ca: 'root' }])
    const path = ['pki', 'ca', 'root', 'crl']
    expect(queuedOps()).toHaveLength(2)
    expect(queuedOps()).toEqual(
      expect.arrayContaining([
        { op: 'delete', path, value: 'MIICold' },
        { op: 'set', path, value: 'MIICnew=', additive: true },
      ]),
    )
  })

  // The page can still show the state from before the last commit.
  it('also replaces a list that the page doesn’t know yet', async () => {
    server.use(http.post('/api/pki/crl', () => HttpResponse.json({ crl: 'MIICnew=', replaces: ['MIICfresh'] })))
    await edit('root')
    await waitFor(() => expect(create()).toBeEnabled())
    await userEvent.click(create())
    await screen.findByText(/^Created/)
    await click('Queue changes')
    expect(queuedOps()).toContainEqual({ op: 'delete', path: ['pki', 'ca', 'root', 'crl'], value: 'MIICfresh' })
    expect(queuedOps()).toHaveLength(2)
  })

  it('can’t be forgotten while it is created', async () => {
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.post('/api/pki/crl', async () => {
        await waiting
        return HttpResponse.json({ crl: 'MIICnew=', replaces: ['MIICold'] })
      }),
    )
    await edit('root')
    await waitFor(() => expect(create()).toBeEnabled())
    await userEvent.click(create())
    expect(screen.getByRole('button', { name: 'Queue changes' })).toBeDisabled()
    await userEvent.type(field('Description'), '{Enter}')
    await click('Cancel')
    await click('Keep editing')
    answer()
    await screen.findByText(/^Created/)
    await click('Queue changes')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toHaveLength(2)
  })

  it('says if it isn’t known whether the CA can sign', async () => {
    server.use(http.get('/api/pki/expiry', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    await edit('root')
    expect(await screen.findByText('Failed to load which CAs can sign.')).toBeInTheDocument()
    expect(create()).toBeDisabled()
  })

  it('says if nothing is revoked', async () => {
    server.use(http.post('/api/pki/crl', () => HttpResponse.json({ error: 'Nothing is revoked.' }, { status: 409 })))
    await edit('root')
    await waitFor(() => expect(create()).toBeEnabled())
    await userEvent.click(create())
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing is revoked.')
  })

  it('isn’t offered without a usable key, and says why', async () => {
    await edit('locked')
    expect(await screen.findByText(/^Can't be created here\. Its private key has a password\./)).toBeInTheDocument()
    expect(create()).toBeDisabled()
  })
})
