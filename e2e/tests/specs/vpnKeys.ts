import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const FILES = ['ca', 'certificate', 'key', 'publicKey'] as const

/** A CA and a certificate from it with its key pair, as PEM. Created for each
 * run, so that none is in the repository. */
export function createVpnKeys(): Record<(typeof FILES)[number], string> {
  const dir = mkdtempSync(join(tmpdir(), 'vyos-client-vpn-'))
  const openssl = (...args: string[]) =>
    execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] })
  try {
    // prettier-ignore
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'caKey', '-out', 'ca', '-days', '3650',
      '-subj', '/CN=e2e-vpn-ca', '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
    openssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'key', '-out', 'request', '-subj', '/CN=vpn.example.com')
    // prettier-ignore
    openssl('x509', '-req', '-in', 'request', '-CA', 'ca', '-CAkey', 'caKey', '-CAcreateserial', '-out', 'certificate',
      '-days', '3650')
    openssl('pkey', '-in', 'key', '-pubout', '-out', 'publicKey')
    const [ca, certificate, key, publicKey] = FILES.map((name) => readFileSync(join(dir, name), 'utf8'))
    return { ca, certificate, key, publicKey }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The text between the first and the last line, as VyOS stores it. */
export const pemBody = (pem: string) => pem.replace(/-----[^-]+-----|\s/g, '')
