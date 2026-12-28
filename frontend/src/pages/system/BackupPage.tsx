import { Alert, List, Text } from '@mantine/core'
import Section from '../../components/Section'
import BackupDownload from '../../components/system/BackupDownload'
import BackupRestore from '../../components/system/BackupRestore'
import { useCommitConfirm } from '../../hooks/useSafeApply'

/** The whole configuration as a file, with all secrets. */
export default function BackupPage() {
  const { blockedReason } = useCommitConfirm(true)

  return (
    <>
      <Text size="sm" component="div" mb="md">
        A backup is the running configuration, also what isn't saved yet. It doesn't contain:
        <List size="sm" mt={4} listStyleType="disc">
          <List.Item>scripts and other files on the router</List.Item>
          <List.Item>
            VPN files in <code>/config/auth</code>
          </List.Item>
          <List.Item>the data and images of containers</List.Item>
          <List.Item>the VyOS image</List.Item>
          <List.Item>changes that are only queued in this app</List.Item>
        </List>
      </Text>
      {blockedReason && (
        <Alert color="yellow" py="xs" mb="md">
          {blockedReason}
        </Alert>
      )}
      <Section title="Download">
        <BackupDownload />
      </Section>
      <Section title="Restore">
        <BackupRestore />
      </Section>
    </>
  )
}
