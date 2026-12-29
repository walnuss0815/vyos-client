import { Title } from '@mantine/core'
import { matchPath, Outlet, useLocation } from 'react-router-dom'
import BackLink from './BackLink'

interface MoreLayoutProps {
  /** The address of the tab. */
  to: string
  pages: { to: string; title: string }[]
}

/** The frame of an area's tab "More": the list of its pages, and each of them
 * with a title and the way back. */
export default function MoreLayout({ to, pages }: MoreLayoutProps) {
  const { pathname, search } = useLocation()
  const page = pages.find((page) => matchPath({ path: page.to, end: false }, pathname))

  return (
    <>
      {page && (
        <>
          <BackLink to={to + search} label="More" />
          <Title order={2} size="h4" mt={4} mb="md">
            {page.title}
          </Title>
        </>
      )}
      <Outlet />
    </>
  )
}
