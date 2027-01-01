import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configTree,
  enterPassword,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  setConfig,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

const CA = 'e2e-ca'
const CERTIFICATE = 'e2e-cert'
const KEY_PAIR = 'e2e-pair'
const DH = 'e2e-dh'
const OPENSSH = 'e2e-ssh'
const ROOT = 'e2e-root'
const SUB = 'e2e-sub'
const SERVER = 'e2e-server'
const CLIENT = 'e2e-client'
const SELF_SIGNED = 'e2e-self'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['pki', 'ca', CA],
    ['pki', 'certificate', CERTIFICATE],
    ...[ROOT, SUB].map((name) => ['pki', 'ca', name]),
    ...[SERVER, CLIENT, SELF_SIGNED].map((name) => ['pki', 'certificate', name]),
    ['pki', 'key-pair', KEY_PAIR],
    ['pki', 'dh', DH],
    ['service', 'ssh'],
    ['pki', 'openssh', OPENSSH],
    ['pki', 'x509'],
  ]),
)

const pem: Record<
  'certificate' | 'key' | 'encryptedKey' | 'publicKey' | 'crl' | 'dh' | 'sshKey' | 'sshKey.pub',
  string
> = {
  certificate: '',
  key: '',
  encryptedKey: '',
  publicKey: '',
  crl: '',
  dh: '',
  sshKey: '',
  'sshKey.pub': '',
}

/** Creates the keys for each run, so that none is in the repository. */
test.beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'vyos-client-pki-'))
  const file = (name: string) => join(dir, name)
  const openssl = (...args: string[]) =>
    execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] })
  try {
    // prettier-ignore
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'key', '-out', 'certificate',
      '-days', '3650', '-subj', '/CN=e2e-test', '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
    openssl('pkcs8', '-topk8', '-in', 'key', '-out', 'encryptedKey', '-passout', 'pass:e2e')
    openssl('pkey', '-in', 'key', '-pubout', '-out', 'publicKey')
    // VyOS rejects a list without any revoked certificate as invalid.
    writeFileSync(file('index.txt'), 'R\t351231235959Z\t260101000000Z\t01\tunknown\t/CN=revoked\n')
    writeFileSync(file('ca.cnf'), '[ca]\ndefault_ca=e2e\n[e2e]\ndatabase=index.txt\n')
    // prettier-ignore
    openssl('ca', '-gencrl', '-keyfile', 'key', '-cert', 'certificate', '-out', 'crl', '-crldays', '30', '-md', 'sha256',
      '-config', 'ca.cnf')
    openssl('genpkey', '-genparam', '-algorithm', 'DH', '-pkeyopt', 'group:ffdhe2048', '-out', 'dh')
    execFileSync('ssh-keygen', ['-q', '-t', 'rsa', '-b', '2048', '-N', '', '-C', 'e2e', '-f', file('sshKey')])
    for (const name of Object.keys(pem) as (keyof typeof pem)[]) pem[name] = readFileSync(file(name), 'utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

const body = (text: string) => text.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')

/**
 * Pastes real PEM files into every form, and reads them back from the VM: the
 * expiry comes from the certificate that VyOS stores, and VyOS only accepts
 * keys that it can read.
 */
test('stores, changes and deletes certificates and keys through real VyOS commits', async ({ page }) => {
  await login(page)
  // First, because queued secrets are gone after the page is loaded again.
  await page.goto('/service/ssh')
  await page.getByRole('button', { name: 'Switch on SSH' }).click()
  await choiceField(page, 'Trusted user CA').fill(OPENSSH)
  await queueSettings(settingsForm(page, 'SSH'))
  await page.goto('/pki/cas')
  let drawer = await openDrawer(page, 'Add CA')
  await textField(drawer, 'Name').fill(CA)
  await textField(drawer, 'Certificate').fill(pem.certificate)
  await drawer.getByLabel('Private key', { exact: true }).fill(pem.encryptedKey)
  await drawer.getByRole('checkbox', { name: 'The key is protected with a password' }).check()
  await textField(await addEntry(drawer, 'revocation list'), 'Revocation list').fill(pem.crl)
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Certificates' }).click()
  drawer = await openDrawer(page, 'Add certificate')
  await textField(drawer, 'Name').fill(CERTIFICATE)
  await textField(drawer, 'Certificate').fill(pem.certificate)
  // Pasted like by a user: the browser changes the line breaks.
  await drawer.getByLabel('Private key', { exact: true }).focus()
  await page.evaluate((text) => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
    document.execCommand('insertText', false, text)
  }, pem.key)
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Key Material' }).click()
  drawer = await openDrawer(page, 'Add key pair')
  await textField(drawer, 'Name').fill(KEY_PAIR)
  await drawer.getByLabel('Public key', { exact: true }).fill(pem.publicKey)
  await drawer.getByLabel('Private key', { exact: true }).fill(pem.key)
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add parameters')
  await textField(drawer, 'Name').fill(DH)
  await textField(drawer, 'Parameters').fill(pem.dh)
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add OpenSSH key')
  await textField(drawer, 'Name').fill(OPENSSH)
  await drawer.getByLabel('Public key', { exact: true }).fill(pem['sshKey.pub'])
  await drawer.getByLabel('Private key', { exact: true }).fill(pem.sshKey)
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Defaults' }).click()
  let defaults = settingsForm(page, 'certificate defaults')
  await textField(defaults, 'Country').fill('DE')
  await textField(defaults, 'City').fill('Berlin')
  await queueSettings(defaults)
  expect(await page.content()).not.toContain(body(pem.key).slice(0, 60))
  await commitPendingChanges(page)

  const expiry = new RegExp(String(new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000).getFullYear()))
  await page.goto('/pki/cas')
  await expect(tableRow(page, CA)).toContainText('Private key')
  await expect(tableRow(page, CA)).toContainText(expiry)
  await page.goto('/pki/certificates')
  await expect(tableRow(page, CERTIFICATE)).toContainText(expiry)

  await page.goto('/config-tree/set-commands')
  const commands = page.locator('pre')
  await expect(commands).toContainText(`pki certificate ${CERTIFICATE} private key '••••••••'`)
  await expect(commands).not.toContainText(body(pem.key).slice(0, 60))
  await expect(commands).toContainText(`pki openssh ${OPENSSH} private key '••••••••'`)
  await expect(commands).not.toContainText(body(pem.sshKey).slice(-60))

  await page.goto('/pki/cas')
  drawer = await openDrawer(page, `Edit CA ${CA}`)
  await drawer.getByRole('button', { name: 'Remove Private key' }).click()
  await drawer.getByRole('button', { name: 'Remove revocation list 1' }).click()
  await drawer.getByRole('checkbox', { name: 'Trusted by the whole router' }).check()
  await queueDrawer(drawer)
  await page.goto('/pki/certificates')
  drawer = await openDrawer(page, `Edit certificate ${CERTIFICATE}`)
  await textField(drawer, 'Description').fill('e2e')
  await drawer.getByRole('checkbox', { name: 'Revoked' }).check()
  await queueDrawer(drawer)
  await page.goto('/pki/key-material')
  await page.getByRole('button', { name: `Delete key pair ${KEY_PAIR}` }).click()
  await page.getByRole('button', { name: `Delete DH parameters ${DH}` }).click()
  await page.goto('/service/ssh')
  await choiceField(page, 'Trusted user CA').fill('')
  await queueSettings(settingsForm(page, 'SSH'))
  await page.goto('/pki/key-material')
  await page.getByRole('button', { name: `Delete OpenSSH key ${OPENSSH}` }).click()
  await page.goto('/pki/defaults')
  defaults = settingsForm(page, 'certificate defaults')
  await textField(defaults, 'Country').fill('')
  await textField(defaults, 'City').fill('')
  await queueSettings(defaults)
  await commitPendingChanges(page)

  await page.goto('/pki/cas')
  await expect(tableRow(page, CA)).toHaveText(/^e2e-ca\s*none/)
  await page.goto('/pki/certificates')
  await expect(tableRow(page, CERTIFICATE)).toHaveText(/^e2e-certRevokedPrivate key\s*e2e/)
  await page.goto('/pki/key-material')
  await expect(page.getByText('No key pairs yet.')).toBeVisible()
  await expect(page.getByText('No OpenSSH keys yet.')).toBeVisible()
  await expect(page.getByText('No Diffie-Hellman parameters yet.')).toBeVisible()
})

/** Fills in and queues the form that generates a CA or a certificate. */
async function generate(
  page: Page,
  target: 'CA' | 'certificate',
  name: string,
  { signedBy, key, client }: { signedBy?: string; key?: string; client?: true } = {},
) {
  await page.goto(target === 'CA' ? '/pki/cas' : '/pki/certificates')
  const drawer = await openDrawer(page, `Generate ${target}`)
  await textField(drawer, 'Name').fill(name)
  if (client) await choiceField(drawer, 'For').selectOption('client')
  if (signedBy) await choiceField(drawer, 'Signed by').selectOption(signedBy)
  await textField(drawer, 'Common name').fill(`${name}.example.com`)
  if (target === 'certificate' && !client) await addToList(drawer, 'Alternative names', '192.0.2.1')
  if (key) await choiceField(drawer, 'Key').selectOption(key)
  await drawer.getByRole('button', { name: 'Queue changes' }).click()
  // An RSA key of 4096 bits takes a while.
  await expect(drawer).toHaveCount(0, { timeout: 45_000 })
}

/** Runs openssl with files that are deleted again. Returns what it prints, also
 * if it fails. */
function opensslWith(files: Record<string, string>, ...args: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'vyos-client-pki-'))
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
    const { stdout, stderr } = spawnSync('openssl', args, { cwd: dir, encoding: 'utf8' })
    return stdout + stderr
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

type Entry = { certificate: string; private: { key: string }; crl?: string | string[] }
const pkiOnRouter = async () =>
  (await configTree('pki')) as { ca: Record<string, Entry>; certificate: Record<string, Entry> }

/** Everything comes back from the router, so VyOS has accepted it. */
test('generates CAs, certificates and a revocation list that openssl accepts', async ({ page }) => {
  await login(page)
  await generate(page, 'CA', ROOT)
  await commitPendingChanges(page)
  // Reloading a page drops queued keys, so each is committed on its own.
  await generate(page, 'CA', SUB, { signedBy: ROOT })
  await commitPendingChanges(page)
  await generate(page, 'certificate', SERVER, { signedBy: SUB })
  await commitPendingChanges(page)
  await generate(page, 'certificate', CLIENT, { signedBy: ROOT, client: true, key: 'rsa-4096' })
  await commitPendingChanges(page)
  await generate(page, 'certificate', SELF_SIGNED, { key: 'rsa-2048' })
  await commitPendingChanges(page)

  const pki = await pkiOnRouter()
  const armor = (kind: string, text: string) =>
    `-----BEGIN ${kind}-----\n${text.match(/.{1,64}/g)!.join('\n')}\n-----END ${kind}-----\n`
  const files: Record<string, string> = {}
  for (const [name, entry] of Object.entries({ ...pki.ca, ...pki.certificate })) {
    if (!name.startsWith('e2e-')) continue
    files[`${name}.pem`] = armor('CERTIFICATE', entry.certificate)
    files[`${name}.key`] = armor('PRIVATE KEY', entry.private.key)
    expect(opensslWith(files, 'pkey', '-in', `${name}.key`, '-pubout')).toBe(
      opensslWith(files, 'x509', '-in', `${name}.pem`, '-noout', '-pubkey'),
    )
  }
  const verify = (name: string, root: string, purpose: string, ...more: string[]) =>
    // prettier-ignore
    opensslWith(files, 'verify', '-x509_strict', '-CAfile', `${root}.pem`, '-untrusted', `${SUB}.pem`,
      '-purpose', purpose, ...more, `${name}.pem`)
  const isServer = (name: string) => ['-verify_hostname', `${name}.example.com`]
  expect(verify(ROOT, ROOT, 'any')).toBe(`${ROOT}.pem: OK\n`)
  expect(verify(SUB, ROOT, 'any')).toBe(`${SUB}.pem: OK\n`)
  expect(verify(SERVER, ROOT, 'sslserver', ...isServer(SERVER))).toBe(`${SERVER}.pem: OK\n`)
  expect(verify(SERVER, ROOT, 'sslserver', '-verify_ip', '192.0.2.1')).toBe(`${SERVER}.pem: OK\n`)
  expect(verify(CLIENT, ROOT, 'sslclient')).toBe(`${CLIENT}.pem: OK\n`)
  expect(verify(SELF_SIGNED, SELF_SIGNED, 'sslserver', ...isServer(SELF_SIGNED))).toBe(`${SELF_SIGNED}.pem: OK\n`)
  expect(verify(CLIENT, ROOT, 'sslserver')).toContain('unsuitable certificate purpose')

  await page.goto('/pki/certificates')
  await page.getByRole('button', { name: `Download certificate ${SERVER}` }).click()
  await enterPassword(page, 'wrong')
  await expect(page.getByText('Wrong password.')).toBeVisible()
  const file = await downloaded(page, `${SERVER}.pem`)
  // Only with what is in the file, except for the root.
  const exported = { 'file.pem': file, 'root.pem': files[`${ROOT}.pem`] }
  expect(
    // prettier-ignore
    opensslWith(exported, 'verify', '-x509_strict', '-CAfile', 'root.pem', '-untrusted', 'file.pem',
      '-purpose', 'sslserver', ...isServer(SERVER), 'file.pem'),
  ).toBe('file.pem: OK\n')
  expect(opensslWith(exported, 'pkey', '-in', 'file.pem', '-pubout')).toBe(
    opensslWith(exported, 'x509', '-in', 'file.pem', '-noout', '-pubkey'),
  )
  expect(file.match(/BEGIN CERTIFICATE/g)).toHaveLength(3)
  expect([ROOT, SUB].some((ca) => body(file).includes(pki.ca[ca].private.key))).toBe(false)

  let drawer = await openDrawer(page, `Edit certificate ${CLIENT}`)
  await drawer.getByRole('checkbox', { name: 'Revoked' }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/pki/cas')
  drawer = await openDrawer(page, `Edit CA ${SUB}`)
  await drawer.getByRole('button', { name: 'Create from revoked certificates' }).click()
  await expect(drawer.getByRole('alert')).toContainText('No certificate of this CA is marked as revoked')
  await drawer.getByRole('button', { name: 'Cancel' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: `Download certificate of CA ${ROOT}` }).click(),
  ])
  expect(download.suggestedFilename()).toBe(`${ROOT}.crt`)
  expect(readFileSync(await download.path(), 'utf8')).toBe(files[`${ROOT}.pem`])
  // The second list replaces the first.
  for (let i = 0; i < 2; i++) {
    drawer = await openDrawer(page, `Edit CA ${ROOT}`)
    await drawer.getByRole('button', { name: 'Create from revoked certificates' }).click()
    await expect(drawer.getByText('Created. It replaces')).toBeVisible()
    await queueDrawer(drawer)
    await commitPendingChanges(page)
  }
  // With a second list, this would be an array.
  files['crl.pem'] = armor('X509 CRL', (await pkiOnRouter()).ca[ROOT].crl as string)
  expect(verify(CLIENT, ROOT, 'sslclient', '-crl_check', '-CRLfile', 'crl.pem')).toContain('certificate revoked')
  expect(verify(SUB, ROOT, 'any', '-crl_check', '-CRLfile', 'crl.pem')).toBe(`${SUB}.pem: OK\n`)
})

/** Answers the password dialog and returns the text of the file. */
async function downloaded(page: Page, name: string): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), enterPassword(page)])
  expect(download.suggestedFilename()).toBe(name)
  const text = readFileSync(await download.path(), 'utf8')
  await download.delete()
  return text
}

test('downloads a key with its password, and nothing without a key', async ({ page }) => {
  await setConfig([
    ['pki', 'certificate', CERTIFICATE, 'certificate', body(pem.certificate)],
    ['pki', 'certificate', CERTIFICATE, 'private', 'key', body(pem.encryptedKey)],
    ['pki', 'certificate', CERTIFICATE, 'private', 'password-protected'],
    ['pki', 'certificate', CLIENT, 'certificate', body(pem.certificate)],
  ])
  await login(page)
  await page.goto('/pki/certificates')
  await page.getByRole('button', { name: `Download certificate ${CERTIFICATE}` }).click()
  const files = { 'file.pem': await downloaded(page, `${CERTIFICATE}.pem`) }
  await expect(page.getByText(/still protected with its own password/)).toBeVisible()
  expect(opensslWith(files, 'pkey', '-in', 'file.pem', '-passin', 'pass:e2e', '-pubout')).toBe(pem.publicKey)
  expect(opensslWith(files, 'pkey', '-in', 'file.pem', '-passin', 'pass:wrong', '-pubout')).not.toContain('PUBLIC KEY')

  await page.getByRole('button', { name: `Download certificate ${CLIENT}` }).click()
  await expect(page.getByText(`${CLIENT} has no private key on the router`)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

/**
 * There is no certificate authority to ask on the VM. VyOS checks the
 * settings first and then runs certbot, so an error of certbot means that it
 * accepted them.
 */
test('requests an ACME certificate with settings that VyOS accepts', async ({ page }) => {
  await login(page)
  await page.goto('/pki/certificates')
  const drawer = await openDrawer(page, 'Add certificate')
  await textField(drawer, 'Name').fill(CERTIFICATE)
  await drawer.getByRole('button', { name: 'Request it automatically (ACME)' }).click()
  await addToList(drawer, 'Domains', 'a.example.com', 'b.example.com')
  await textField(drawer, 'Email').fill('admin@example.com')
  await textField(drawer, 'Listen address').fill('10.0.2.15')
  await choiceField(drawer, 'RSA key size').selectOption('4096')
  await textField(drawer, 'Server').fill('https://127.0.0.1:9/directory')
  await queueDrawer(drawer)

  await page.getByLabel('Safe apply').uncheck()
  await page.getByRole('button', { name: 'Commit', exact: true }).click()
  await expect(page.getByText(/Certbot request failed for "e2e-cert"/).first()).toBeVisible({ timeout: 60_000 })
})
