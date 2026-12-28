import { useMutation, useMutationState, useQueryClient, type MutationState } from '@tanstack/react-query'

/**
 * Runs a diagnosis on request. It can take minutes, so it goes on if another
 * page is opened, and its result is still there after coming back. Signing out
 * forgets it.
 */
export function useDiagnosis<Result, Input = void>(tool: string, run: (input: Input) => Promise<Result>) {
  const mutationKey = ['diagnostics', tool]
  const mutations = useQueryClient().getMutationCache()
  const { mutate } = useMutation({ mutationKey, mutationFn: run, gcTime: Infinity })
  const last = useMutationState({
    filters: { mutationKey },
    select: (mutation) => mutation.state as MutationState<Result, Error, Input>,
  }).at(-1)

  return {
    run: (input: Input) => {
      mutations.findAll({ mutationKey }).forEach((previous) => mutations.remove(previous))
      mutate(input)
    },
    running: last?.status === 'pending',
    input: last?.variables,
    result: last?.data,
    error: last?.error?.message,
    startedAt: last && new Date(last.submittedAt).toLocaleTimeString(),
  }
}
