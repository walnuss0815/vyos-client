import { Alert, Anchor, Button, Loader, NativeSelect, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useReturnFocus } from '../../hooks/useReturnFocus'
import { useRouterAddresses } from '../../hooks/useRouterAddresses'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { downloadTextFile } from '../../lib/downloadFile'
import { hostError, type OpenvpnValues } from '../../lib/openvpnForm'
import type { Queued } from '../../lib/queuedRows'
import { createOpenvpnClientFile, getOpenvpnClientCertificates } from '../../lib/vyosApi'
import LoadError from '../LoadError'
import Modal from '../Modal'
import PasswordDialog from '../PasswordDialog'
import ServerAddressField from '../ServerAddressField'

type Server = Queued<OpenvpnValues & { name: string }>

interface ClientFileProps {
  server: Server
  /** Gets the name of the file that was saved, or undefined when a new download starts. */
  onSaved: (fileName?: string) => void
}

/** The button that downloads the file for a client of an OpenVPN server. Older
 * versions of VyOS leave the tls-crypt or tls-auth key out of it. */
export default function ClientFile({ server, onSaved }: ClientFileProps) {
  const { generate } = useRouterOptions()
  const [open, setOpen] = useState(false)
  const hasTlsKey = server.cryptKey !== '' || server.authKey !== ''
  const canCreate = generate?.openvpnClient && (!hasTlsKey || generate.openvpnClientTlsKey)
  if (!canCreate || server.queued === 'new' || server.queued === 'deleted') return null

  return (
    <>
      <Button
        variant="default"
        onClick={() => {
          onSaved()
          setOpen(true)
        }}
      >
        Create client file
      </Button>
      {open && <ClientFileDialog server={server} onSaved={onSaved} onClose={() => setOpen(false)} />}
    </>
  )
}

function ClientFileDialog({ server, onSaved, onClose }: ClientFileProps & { onClose: () => void }) {
  const { name } = server
  const title = `Create a client file for ${name}`
  // The second dialog below opens while the focus is in the first one, which is
  // gone when it closes.
  useReturnFocus()
  const { data, isError } = useQuery({
    queryKey: ['openvpn-client-certificates', name],
    queryFn: () => getOpenvpnClientCertificates(name),
    // Only for this dialog: the certificates can change.
    gcTime: 0,
  })
  const addresses = [...new Set([server.localHost, ...useRouterAddresses()].filter(Boolean))]
  const [certificate, setCertificate] = useState('')
  const [edited, setAddress] = useState<string>()
  const [submitted, setSubmitted] = useState(false)
  const address = (edited ?? addresses[0] ?? '').trim()

  if (!data || data.problem || !data.certificates.some(({ problem }) => !problem)) {
    return (
      <Modal
        title={title}
        onClose={onClose}
        footer={
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
        }
      >
        {isError && <LoadError>Failed to load the certificates for clients.</LoadError>}
        {!data && !isError && <Loader size="sm" role="status" aria-label="Loading" />}
        {data?.problem && (
          <Alert color="yellow" py="xs">
            {data.problem}
          </Alert>
        )}
        {data && !data.problem && (
          <Stack gap="xs">
            <Text inherit>
              {data.certificates.length === 0
                ? 'There is no certificate for a client yet. '
                : 'No certificate fits a client of this server. '}
              Generate one for a client under{' '}
              <Anchor component={Link} to="/pki/certificates" inherit>
                PKI
              </Anchor>
              , signed by a CA that {name} accepts, and commit it.
            </Text>
            {data.certificates.map(({ name, problem }) => (
              <Text key={name} size="xs" c="dimmed">
                {name}: {problem}
              </Text>
            ))}
          </Stack>
        )}
      </Modal>
    )
  }

  const errors = {
    certificate: submitted && !certificate && 'Choose a certificate.',
    address: hostError(address) ?? (submitted && !address && 'Enter an address.'),
  }

  return (
    <PasswordDialog
      title={title}
      confirmLabel="Download"
      note={`The file has the private key of the client${
        server.queued ? ', and is without your queued changes' : ''
      }. The app logs who has downloaded it.`}
      check={() => {
        setSubmitted(true)
        return certificate !== '' && address !== '' && !hostError(address)
      }}
      request={(password) => createOpenvpnClientFile(name, { certificate, address, password })}
      onDone={({ fileName, content }) => {
        downloadTextFile(fileName, content)
        onSaved(fileName)
      }}
      onClose={onClose}
    >
      <NativeSelect
        label="Certificate of the client"
        required
        value={certificate}
        onChange={(e) => setCertificate(e.target.value)}
        error={errors.certificate}
        description="Each client needs one of its own."
        data={[
          { value: '', label: 'Choose a certificate' },
          ...data.certificates.map(({ name, problem }) => ({
            value: name,
            label: problem ? `${name}: ${problem}` : name,
            disabled: !!problem,
          })),
        ]}
      />
      <ServerAddressField
        suggestions={addresses}
        value={edited ?? address}
        onChange={setAddress}
        error={errors.address}
      />
      {server.rawOptions.length > 0 && (
        <Alert color="yellow" py="xs">
          VyOS leaves out the raw options of {name}. If a client needs some of them too, add them to the file.
        </Alert>
      )}
    </PasswordDialog>
  )
}
