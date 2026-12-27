import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/config-tree/tree', label: 'Tree' },
  { to: '/config-tree/set-commands', label: 'Set Commands' },
  { to: '/config-tree/import', label: 'Import' },
]

export default function ConfigTreeLayout() {
  return (
    <AreaLayout
      title="Config Tree"
      help="The whole configuration, including what has no page of its own. Downloads contain the configuration on the router, without queued changes. Passwords and keys are masked in them, so they can't be imported again."
      tabs={tabs}
    />
  )
}
