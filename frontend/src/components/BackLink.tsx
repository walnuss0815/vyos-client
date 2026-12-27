import { Anchor } from '@mantine/core'
import IconArrowLeft from '@tabler/icons-react/icons/IconArrowLeft'
import { Link } from 'react-router-dom'

/** The way back from a page to the one that lists it. */
export default function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Anchor component={Link} to={to} size="xs" className="inline-flex items-center gap-1">
      <IconArrowLeft aria-hidden size={14} />
      {label}
    </Anchor>
  )
}
