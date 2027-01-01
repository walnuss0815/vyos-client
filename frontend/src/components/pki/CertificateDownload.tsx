import { useState } from 'react'
import { downloadTextFile } from '../../lib/downloadFile'
import { downloadProblem } from '../../lib/pkiDownload'
import type { PKICertificate } from '../../lib/pkiTypes'
import type { Queued } from '../../lib/queuedRows'
import { exportCertificate } from '../../lib/vyosApi'
import PasswordDialog from '../PasswordDialog'
import RowAction from '../RowAction'

/** The last download, for a message above the table. */
export interface DownloadNotice {
  name: string
  /** What was saved. Without it, downloadProblem says why nothing was. */
  saved?: string
}

interface CertificateDownloadProps {
  certificate: Queued<PKICertificate>
  /** Gets undefined when a new download starts. */
  onNotice: (notice?: DownloadNotice) => void
}

/** The button of a row that downloads a certificate with its key. */
export default function CertificateDownload({ certificate, onNotice }: CertificateDownloadProps) {
  const [asking, setAsking] = useState(false)
  const { name, queued } = certificate

  function start() {
    const hasProblem = downloadProblem(certificate) !== undefined
    onNotice(hasProblem ? { name } : undefined)
    setAsking(!hasProblem)
  }

  return (
    <>
      <RowAction kind="download" target={`certificate ${name}`} onClick={start} />
      {asking && (
        <PasswordDialog
          title={`Download certificate ${name}?`}
          confirmLabel="Download"
          note={`The file has the certificate, the CAs above it that are on the router, and its private key${
            queued ? ', without your queued changes' : ''
          }. The app logs who has downloaded it.`}
          request={(password) => exportCertificate(name, password)}
          onDone={({ fileName, content }) => {
            downloadTextFile(fileName, content)
            onNotice({
              name,
              saved: content.includes('BEGIN ENCRYPTED PRIVATE KEY')
                ? `Downloaded ${fileName}. The private key in it is still protected with its own password.`
                : `Downloaded ${fileName}. It contains the private key in plain text, so store it safely and don't send it unencrypted.`,
            })
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  )
}
