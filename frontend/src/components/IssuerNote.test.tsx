import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import HttpsPage from '../pages/service/HttpsPage'
import SyslogPage from '../pages/system/SyslogPage'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import X509Fields from './vpn/X509Fields'

const note = /signed by root, which is not chosen/

beforeEach(() =>
  server.use(
    http.get('/api/pki/expiry', () =>
      HttpResponse.json({ certificates: [], cas: [{ name: 'office', issuedBy: ['root'] }, { name: 'root' }] }),
    ),
  ),
)
const load = (path: string, data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === path ? data : {} }),
    ),
  )

describe('a CA without the one above it', () => {
  const x509 = (caCertificates: string[], needsIssuers: boolean) => (
    <X509Fields
      value={{ certificate: '', passphrase: undefined, isSet: { passphrase: false }, caCertificates }}
      onChange={() => {}}
      path={[]}
      submitted={false}
      caHint=""
      caRequired
      needsIssuers={needsIssuers}
    />
  )

  it('is noted for IPsec, until that is chosen too', async () => {
    const { rerender } = renderWithProviders(x509(['office'], true))
    expect(await screen.findByText(note)).toHaveTextContent('Choose it too.')
    rerender(x509(['office', 'root'], true))
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    // VyOS adds it itself.
    rerender(x509(['office'], false))
    expect(screen.queryByText(note)).not.toBeInTheDocument()
  })

  it('is noted for the HTTPS API only if clients need a certificate', async () => {
    load('service', { https: { certificates: { certificate: 'web', 'ca-certificate': 'office' } } })
    renderWithProviders(<HttpsPage />)
    const choice = await screen.findByRole('combobox', { name: 'Ask clients for a certificate' })
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice, 'optional')
    expect(screen.getByText(note)).toBeInTheDocument()
  })

  it('is noted for syslog only if the server is checked', async () => {
    const tls = { enable: {}, 'ca-certificate': 'office', 'auth-mode': 'certvalid' }
    load('system', { syslog: { remote: { 'logs.example.com': { facility: { all: {} }, protocol: 'tcp', tls } } } })
    renderWithProviders(<SyslogPage />)
    await userEvent.click(await screen.findByRole('button', { name: /^Edit .*logs\.example\.com/ }))
    expect(await screen.findByText(note)).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Check of the server' }), '')
    expect(screen.queryByText(note)).not.toBeInTheDocument()
  })
})
