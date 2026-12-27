import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/container/containers', label: 'Containers' },
  { to: '/container/networks', label: 'Networks' },
  { to: '/container/registries', label: 'Registries' },
  { to: '/container/images', label: 'Images' },
]

export default function ContainerLayout() {
  return (
    <AreaLayout
      title="Container"
      help="Images are pulled and deleted immediately. All other changes are queued until you commit."
      tabs={tabs}
    />
  )
}
