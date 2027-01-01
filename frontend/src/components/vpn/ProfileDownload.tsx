import { Alert, Anchor, Button, Loader, NativeSelect, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useRouterAddresses } from '../../hooks/useRouterAddresses'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { requestErrorText } from '../../lib/api'
import { downloadTextFile } from '../../lib/downloadFile'
import { hostError } from '../../lib/openvpnForm'
import type { Queued } from '../../lib/queuedRows'
import type { Connection } from '../../lib/vpnRemoteAccessForm'
import { createIpsecProfile, getIpsecProfileInfo, type ProfileSystem } from '../../lib/vyosApi'
import LoadError from '../LoadError'
import Modal from '../Modal'
import RowAction from '../RowAction'
import ServerAddressField from '../ServerAddressField'

const SYSTEMS: Record<ProfileSystem, { label: string; mimeType: string; use: ReactNode }> = {
  ios: {
    label: 'iPhone, iPad and Mac',
    // Safari only offers to install it with this type.
    mimeType: 'application/x-apple-aspen-config',
    use: 'Open the file on the device and install the profile in its settings. If the certificate of this router is from a CA under PKI, the file also has that CA, so that the device trusts it.',
  },
  windows: {
    label: 'Windows',
    mimeType: 'text/plain',
    use: (
      <>
        Open PowerShell on the PC and paste the lines of the file. If the certificate of this router is from a CA under PKI,
        Windows also needs that CA: download its certificate under{' '}
        <Anchor component={Link} to="/pki/cas" inherit>
          PKI &gt; Certificate Authorities
        </Anchor>
        , open it on the PC and install it for the local machine under “Trusted Root Certification Authorities”.
      </>
    ),
  },
}

interface ProfileDownloadProps {
  connection: Queued<Connection>
  /** Gets what was saved and how to install it, or undefined when a new download starts. */
  onNotice: (notice?: ReactNode) => void
}

/** The button of a row that downloads the settings for the VPN client of a
 * phone or computer. */
export default function ProfileDownload({ connection, onNotice }: ProfileDownloadProps) {
  const { generate } = useRouterOptions()
  const [open, setOpen] = useState(false)
  const systems: ProfileSystem[] = []
  if (generate?.ipsecProfileIos) systems.push('ios')
  if (generate?.ipsecProfileWindows) systems.push('windows')
  if (systems.length === 0 || connection.queued === 'new' || connection.queued === 'deleted') return null

  return (
    <>
      <RowAction
        kind="download"
        target={`profile for IPsec connection ${connection.name}`}
        onClick={() => {
          onNotice()
          setOpen(true)
        }}
      />
      {open && (
        <ProfileDialog connection={connection} systems={systems} onNotice={onNotice} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

interface ProfileDialogProps extends ProfileDownloadProps {
  systems: ProfileSystem[]
  onClose: () => void
}

function ProfileDialog({ connection, systems, onNotice, onClose }: ProfileDialogProps) {
  const { name, localId, localAddress, queued } = connection
  const { data, isError } = useQuery({
    queryKey: ['ipsec-profile', name],
    queryFn: () => getIpsecProfileInfo(name),
    // Only for this dialog: the connection and its certificate can change.
    gcTime: 0,
  })
  const [system, setSystem] = useState(systems[0])
  const routerAddresses = useRouterAddresses()
  const candidates = system === 'windows' ? (data?.windowsAddresses ?? []) : [localId, ...routerAddresses, localAddress]
  const addresses = [...new Set(candidates.filter((a) => a && a !== 'any' && !hostError(a)))]
  const [edited, setAddress] = useState<string>()
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const closed = useRef(false)
  // Also closed by leaving the page.
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
    }
  }, [])

  const address = (edited ?? addresses[0] ?? '').trim()
  const addressError = hostError(address)
  const problem = data?.problems[system]

  async function download() {
    setSubmitted(true)
    if (busy || !address || addressError) return
    setBusy(true)
    setError(undefined)
    try {
      const { fileName, content } = await createIpsecProfile({ connection: name, system, address })
      if (closed.current) return
      downloadTextFile(fileName, content, SYSTEMS[system].mimeType)
      onNotice(
        <>
          Downloaded {fileName}. {SYSTEMS[system].use}
        </>,
      )
      onClose()
    } catch (err) {
      setError(requestErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Profile for ${name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="default" onClick={onClose}>
            {data && !problem ? 'Cancel' : 'Close'}
          </Button>
          {data && !problem && (
            <Button loading={busy} onClick={() => void download()}>
              Download
            </Button>
          )}
        </>
      }
    >
      <Stack gap="sm">
        <Text inherit>
          Sets up the VPN client that the system already has
          {queued && ', without your queued changes'}. There is no password in it: users enter their own.
        </Text>
        <NativeSelect
          label="For"
          data-autofocus
          value={system}
          disabled={busy}
          onChange={(e) => {
            setSystem(e.target.value as ProfileSystem)
            // The other one can accept other addresses.
            setAddress(undefined)
            setError(undefined)
          }}
          data={systems.map((value) => ({ value, label: SYSTEMS[value].label }))}
        />
        {isError && <LoadError>Failed to load what the profile needs.</LoadError>}
        {!data && !isError && <Loader size="sm" role="status" aria-label="Loading" />}
        {problem && (
          <Alert color="yellow" py="xs" role="alert">
            {problem}
          </Alert>
        )}
        {data && !problem && (
          <>
            <ServerAddressField
              suggestions={addresses}
              value={edited ?? address}
              onChange={setAddress}
              disabled={busy}
              error={addressError ?? (submitted && !address && 'Enter an address.')}
            />
            <Text size="xs" c="dimmed">
              {SYSTEMS[system].use}
            </Text>
          </>
        )}
        {error && (
          <Alert color="red" py="xs" role="alert">
            {error}
          </Alert>
        )}
      </Stack>
    </Modal>
  )
}
