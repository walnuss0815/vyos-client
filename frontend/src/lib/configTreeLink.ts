/** The address that opens the Config Tree at `path`. The path is in the hash,
 * which the browser doesn't send to the server, so it isn't in any log. */
export const treeAddress = (path: string[]) => `/config-tree/tree#/${path.map(encodeURIComponent).join('/')}`

/** The path in the hash of such an address, or undefined for any other hash. */
export function treePath(hash: string): string[] | undefined {
  if (!hash.startsWith('#/')) return undefined
  try {
    return hash.slice(2).split('/').map(decodeURIComponent)
  } catch {
    return undefined
  }
}
