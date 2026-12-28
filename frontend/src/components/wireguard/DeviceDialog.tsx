import { Alert, Button, Stack } from '@mantine/core'
import { downloadTextFile } from '../../lib/downloadFile'
import { deviceFileName } from '../../lib/wireguardForm'
import Modal from '../Modal'
import QrCode from '../QrCode'

interface DeviceDialogProps {
  name: string
  /** Contains the private key of the device, which exists nowhere else. */
  config: string
  onClose: () => void
}

/** Shows the configuration of a new device, once. */
export default function DeviceDialog({ name, config, onClose }: DeviceDialogProps) {
  return (
    <Modal
      title={`Configuration for ${name}`}
      persistent
      onClose={onClose}
      footer={
        <>
          <Button variant="default" onClick={() => downloadTextFile(deviceFileName(name), config)}>
            Download file
          </Button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <Stack gap="sm">
        <Alert color="yellow" py="xs">
          It only works after you commit the queued changes. It can't be shown again, because its private key is only in
          this window. If you lose it, delete the peer and add it again.
        </Alert>
        <span>Scan the code with the WireGuard app, or import the file there.</span>
        <div className="flex justify-center">
          <QrCode text={config} label={`QR code with the configuration for ${name}`} />
        </div>
      </Stack>
    </Modal>
  )
}
