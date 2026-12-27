import { Alert } from '@mantine/core'

/** What to do before VyOS accepts the server. */
export default function VpnProblems({ problems }: { problems: string[] }) {
  if (problems.length === 0) return null
  return (
    <Alert color="yellow" py="xs" mb="md" title="VyOS will reject the next commit">
      {problems.map((problem) => (
        <div key={problem}>{problem}</div>
      ))}
    </Alert>
  )
}
