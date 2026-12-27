import type { ContainerDefinition } from './containerTypes'
import type { ContainerImage } from './vyosApi'

/** Whether `ref`, the image of a container, means this image. Podman looks
 * among its images for the part after the registry too, so `nginx` is also
 * docker.io/library/nginx:latest. */
export function isImageOf(ref: string, image: ContainerImage): boolean {
  const name = /[:@][^/]*$/.test(ref) ? ref : `${ref}:latest`
  return (
    image.tags.some((tag) => tag === name || tag.endsWith(`/${name}`)) ||
    (/^[0-9a-f]{12,64}$/.test(ref) && image.id.replace(/^sha256:/, '').startsWith(ref))
  )
}

/** The names of the containers that are configured with this image. */
export function containersWithImage(image: ContainerImage, containers: ContainerDefinition[]): string[] {
  const names = containers.filter((c) => c.image && isImageOf(c.image, image)).map((c) => c.name)
  return [...new Set(names)]
}

/** The images that no container uses, neither one in `containers` nor one
 * that exists on the router. Pass the containers of the configuration as it
 * is and as it will be: a commit can still be undone. */
export function unusedImages(images: ContainerImage[], containers: ContainerDefinition[]): ContainerImage[] {
  return images.filter(
    (image) =>
      image.containers === 0 &&
      containersWithImage(image, containers).length === 0 &&
      !containers.some((c) => c.image && isMaybePinned(c.image, image)),
  )
}

/** The list of images doesn't have the digests that `nginx@sha256:…` refers
 * to. So it could mean every nginx, and every image without a name. */
function isMaybePinned(ref: string, image: ContainerImage): boolean {
  if (!ref.includes('@')) return false
  const repository = ref.replace(/@.*$/, '').replace(/:[^/:]*$/, '')
  return image.tags.every((tag) => {
    const name = tag.replace(/:[^/:]*$/, '')
    return tag === '<none>' || name === repository || name.endsWith(`/${repository}`)
  })
}
