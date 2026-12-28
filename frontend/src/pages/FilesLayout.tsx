import AreaLayout from '../components/AreaLayout'
import { useFileBrowserRoots } from '../hooks/useFileBrowser'
import { fileAddress } from '../lib/filePaths'
import NotFoundPage from './NotFoundPage'

export default function FilesLayout() {
  const { data } = useFileBrowserRoots()

  if (data && !data.enabled) return <NotFoundPage />
  return (
    <AreaLayout
      title="Files"
      help="Read-only: VyOS has no way to change files through its API. Files with unmasked passwords or keys, such as config.boot, are not shown."
      tabs={data?.roots?.map((root) => ({ to: fileAddress(root), label: root }))}
    />
  )
}
