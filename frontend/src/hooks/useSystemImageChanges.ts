import { queryOptions } from '@tanstack/react-query'
import { getSystemImageChanges, type SystemImageChanges } from '../lib/vyosApi'

/** What has changed since an image was installed. For the running image, only
 * `unsavedChanges` says something. Others can change the configuration at any
 * time, so it is loaded again and again. */
export const systemImageChangesQuery = (name: string) =>
  queryOptions({
    queryKey: ['system-images', 'changes', name],
    queryFn: () => getSystemImageChanges(name),
    refetchInterval: 10_000,
    gcTime: 0,
  })

/** The last look before the image is chosen: throws if the user has seen something else. */
export async function checkSameChanges(name: string, seen: SystemImageChanges | undefined) {
  // What can't be compared can't be compared now either.
  if (!seen) return
  if (JSON.stringify(await getSystemImageChanges(name)) !== JSON.stringify(seen)) {
    throw new Error('The configuration has changed in the meantime. Close this, and look at the differences again.')
  }
}
