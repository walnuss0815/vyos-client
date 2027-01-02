import { Button, Text } from '@mantine/core'
import { useCommitMessagesStore } from '../store/commitMessages'

/** A bar below every page with what VyOS said to the last commits. */
export default function CommitMessages() {
  const messages = useCommitMessagesStore((s) => s.messages)
  const clear = useCommitMessagesStore((s) => s.clear)
  if (messages.length === 0) return null

  return (
    <div role="status" className="shrink-0 border-t border-warning-500/40 bg-surface-900">
      <div className="mx-auto flex max-w-page items-start justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="scroll-shadow max-h-[30dvh] min-w-0 overflow-y-auto">
          <Text size="sm" fw={500} c="yellow">
            Message from VyOS
          </Text>
          {messages.map((message) => (
            <Text key={message} size="sm" mt={4} className="whitespace-pre-wrap wrap-anywhere">
              {/* VyOS puts several blank lines between its warnings. */}
              {message.replace(/\n(?:[ \t]*\n){2,}/g, '\n\n').trim()}
            </Text>
          ))}
        </div>
        <Button variant="default" className="shrink-0" onClick={clear}>
          Dismiss
        </Button>
      </div>
    </div>
  )
}
