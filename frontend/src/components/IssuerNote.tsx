import { Alert } from '@mantine/core'
import type { ReactNode } from 'react'
import { usePKIExpiry } from '../hooks/usePKIExpiry'
import { unchosenIssuers } from '../lib/pkiParse'

interface IssuerNoteProps {
  /** The names of the chosen CAs. */
  cas: string[]
  /** What happens without the CA above them, and what to do. */
  children: ReactNode
}

/**
 * Says that a chosen CA was signed by one that isn't chosen. Only for what gets
 * nothing but the chosen CAs from VyOS, and trusts no CA whose issuer is missing:
 * OpenVPN, IPsec, the clients of the HTTPS API, syslog and the high availability of
 * the DHCP server. For 802.1X, stunnel, HAProxy, OpenConnect and SSTP clients, VyOS
 * adds the CAs above by itself. Telegraf doesn't need them, and the SSTP server asks
 * for no certificates.
 */
export default function IssuerNote({ cas, children }: IssuerNoteProps) {
  const { cas: expiry } = usePKIExpiry()
  const missing = unchosenIssuers(cas, expiry)
  if (missing.length === 0) return null
  return (
    <Alert color="yellow" py="xs">
      A chosen CA was signed by {missing.join(' or ')}, which is not chosen. VyOS accepts that, but then {children}
    </Alert>
  )
}
