import AreaLayout from '../components/AreaLayout'
import { useFileBrowserRoots } from '../hooks/useFileBrowser'
import { fileAddress } from '../lib/filePaths'

export default function FilesLayout() {
  const { data } = useFileBrowserRoots()

  return (
    <AreaLayout
      title="Files"
      help="Read-only: VyOS has no way to change files through its API. Files with unmasked passwords or keys, such as config.boot, are not shown."
      tabs={data?.roots?.map((root) => ({ to: fileAddress(root), label: root }))}
    />
  )
}
