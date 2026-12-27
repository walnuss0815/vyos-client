import { Alert } from '@mantine/core'
import type { ReactNode } from 'react'

interface CommitProblemsProps {
  /** What to do before VyOS accepts the queued changes. */
  problems: string[]
  /** Buttons that solve them. */
  children?: ReactNode
}

/** Says why the next commit would fail. */
export default function CommitProblems({ problems, children }: CommitProblemsProps) {
  if (problems.length === 0) return null
  return (
    <Alert color="yellow" py="xs" mb="md" title="VyOS will reject the next commit">
      {problems.map((problem) => (
        <div key={problem}>{problem}</div>
      ))}
      {children}
    </Alert>
  )
}
