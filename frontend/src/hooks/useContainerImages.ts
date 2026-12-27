import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getContainerImages, pullContainerImage } from '../lib/vyosApi'

/** The container images on the router. They are not configuration, so they
 * change at once, without the queue. Nothing else changes them, so the list
 * isn't refreshed on its own: whatever pulls or deletes one does that. */
export function useContainerImages() {
  return useQuery({
    queryKey: ['container-images'],
    queryFn: getContainerImages,
    select: (res) => res.images,
  })
}

/** Downloads an image and refreshes the list. Can take several minutes. */
export function usePullContainerImage() {
  const queryClient = useQueryClient()
  return async (name: string) => {
    const { message } = await pullContainerImage(name)
    await queryClient.invalidateQueries({ queryKey: ['container-images'] })
    return message
  }
}
