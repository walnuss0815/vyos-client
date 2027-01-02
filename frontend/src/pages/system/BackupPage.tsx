import { Alert } from '@mantine/core'
import Section from '../../components/Section'
import BackupDownload from '../../components/system/BackupDownload'
import BackupRestore from '../../components/system/BackupRestore'
import { useCommitConfirm } from '../../hooks/useSafeApply'

/** The whole configuration as a file, with all secrets. */
export default function BackupPage() {
  const { blockedReason } = useCommitConfirm(true)

  return (
    <>
      {blockedReason && (
        <Alert color="yellow" py="xs" mb="md">
          {blockedReason}
        </Alert>
      )}
      <Section
        title="Download"
        help="The running configuration, also what isn't saved yet, but no queued changes."
      >
        <BackupDownload />
      </Section>
      <Section title="Restore" help="A restore isn't saved by itself.">
        <BackupRestore />
      </Section>
    </>
  )
}
