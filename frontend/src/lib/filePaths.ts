const segmentsOf = (path: string) => path.split('/').filter(Boolean)

/** The address of the page that shows the file or directory at `path`. */
export function fileAddress(path: string): string {
  return ['/files', ...segmentsOf(path).map(encodeURIComponent)].join('/')
}

/** The path on the router from the part of the address after /files. */
export function filePath(address: string): string {
  return `/${segmentsOf(address).join('/')}`
}

/** Whether the file at `path` is a complete configuration by its name. The
 * backend refuses these, see validateFileBrowserPath. */
export function isConfigFile(path: string): boolean {
  return /^\/config\/tmp[a-z0-9_]{8}$|\/(\.?config\.boot[^/]*|[^/]*\.(boot|pre-migration))$/.test(path)
}

/** The way from the browsable directory that contains `path` down to it.
 * What is above that directory can't be opened. */
export function breadcrumbs(path: string, roots: string[]): { label: string; path: string }[] {
  const root = roots.find((dir) => path === dir || path.startsWith(`${dir}/`))
  if (!root) return [{ label: path, path }]
  let current = root
  return [
    { label: root, path: root },
    ...segmentsOf(path.slice(root.length)).map((label) => {
      current = `${current}/${label}`
      return { label, path: current }
    }),
  ]
}
