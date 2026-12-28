import { Button, Text } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'

interface LoadButtonProps {
  /** With `enabled: false`, so that only this button loads it. */
  query: UseQueryResult<unknown>
  /** Such as "Show hits". After the first time, it is "Refresh". */
  label: string
  /** What failed, such as "Failed to load the hits." */
  error: string
  disabled?: boolean
  /** Submits the form around it, which then has to load. */
  submits?: boolean
}

/** Loads what VyOS should only be asked for on request. */
export default function LoadButton({ query, label, error, disabled, submits }: LoadButtonProps) {
  const { data, isError, isFetching, refetch } = query
  return (
    <>
      {isError && !isFetching && (
        <Text size="sm" c="red" role="alert">
          {error}
        </Text>
      )}
      <Button
        variant="default"
        loading={isFetching}
        disabled={disabled}
        {...(submits ? { type: 'submit' } : { onClick: () => void refetch() })}
      >
        {data === undefined ? label : 'Refresh'}
      </Button>
    </>
  )
}
