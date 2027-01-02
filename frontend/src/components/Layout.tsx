import { ActionIcon, Drawer, Kbd, Loader, UnstyledButton, VisuallyHidden } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import IconBrandGithub from '@tabler/icons-react/icons/IconBrandGithub'
import IconMenu2 from '@tabler/icons-react/icons/IconMenu2'
import IconSearch from '@tabler/icons-react/icons/IconSearch'
import { useQueryClient } from '@tanstack/react-query'
import { Suspense, useEffect, useId, useState } from 'react'
import { matchPath, NavLink, Outlet, useLocation } from 'react-router-dom'
import { usePageExists } from '../hooks/usePageExists'
import { useRouterOptions } from '../hooks/useRouterOptions'
import { useSystemInfo } from '../hooks/useSystemInfo'
import { DEFAULT_DOCUMENT_TITLE } from '../lib/constants'
import NotFoundPage from '../pages/NotFoundPage'
import { useSessionStore } from '../store/session'
import CommitMessages from './CommitMessages'
import ConfigWarningsBanner from './ConfigWarningsBanner'
import ErrorBoundary from './ErrorBoundary'
import { dashboard, menuGroups, menuItems } from './menu'
import NeedsAttention from './NeedsAttention'
import PendingChangesBar from './PendingChangesBar'
import SearchDialog from './search/SearchDialog'
import { SEARCH_KEYS, useSearchShortcut } from './search/useSearchShortcut'
import ThemeToggle from './ThemeToggle'
import LiveChartsRecorder from './LiveChartsRecorder'

function MenuLink({ to, label, icon: Icon }: typeof dashboard) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `mantine-focus-auto flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
          isActive
            ? 'bg-accent-600/15 text-accent-400'
            : 'text-slate-400 hover:bg-surface-800 hover:text-slate-200'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            aria-hidden
            size={18}
            stroke={1.75}
            className={`shrink-0 ${isActive ? '' : 'text-slate-500'}`}
          />
          <span>{label}</span>
        </>
      )}
    </NavLink>
  )
}

function MenuHeader() {
  const hostname = useSystemInfo().data?.hostname ?? DEFAULT_DOCUMENT_TITLE
  return (
    <div className="flex min-w-0 items-center gap-3">
      <img src="/logo.svg" alt="" className="h-8 w-8 shrink-0" />
      <div className="min-w-0">
        <span className="block truncate font-semibold text-white" title={hostname}>
          {hostname}
        </span>
        <span className="block text-xs text-slate-500">VyOS Client</span>
      </div>
    </div>
  )
}

/** The menu below its header: in the sidebar, or in the phone's drawer. */
function Menu() {
  const exists = usePageExists()
  const user = useSessionStore((s) => s.user)
  const logout = useSessionStore((s) => s.logout)
  const queryClient = useQueryClient()
  const id = useId()

  return (
    <>
      <nav aria-label="Main menu" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        <MenuLink {...dashboard} />
        {menuGroups.map(({ label, items }) => (
          <div key={label} className="mt-3">
            <p
              id={`${id}-${label}`}
              className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-slate-500"
            >
              {label}
            </p>
            {/* Safari ignores lists without bullets unless they have the role. */}
            <ul role="list" aria-labelledby={`${id}-${label}`}>
              {items.filter(({ to }) => exists(to)).map((item) => (
                <li key={item.to}>
                  <MenuLink {...item} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-surface-border px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm text-slate-200" title={user ?? undefined}>
            {user}
          </p>
          <ThemeToggle />
        </div>
        <div className="mt-2 flex items-center justify-between">
          <button
            onClick={() => void logout().finally(() => queryClient.clear())}
            className="mantine-focus-auto text-xs font-medium text-slate-400 hover:text-white"
          >
            Sign out
          </button>
          <a
            href="https://github.com/walnuss0815/vyos-client"
            target="_blank"
            rel="noreferrer"
            aria-label="View source on GitHub"
            title="View source on GitHub"
            className="mantine-focus-auto text-slate-500 hover:text-slate-300"
          >
            <IconBrandGithub aria-hidden size={16} stroke={1.75} />
          </a>
        </div>
      </div>
    </>
  )
}

/** The frame of all pages. The menu is a sidebar from the `lg` breakpoint
 * up, and a drawer below it. */
export default function Layout() {
  const systemInfoQuery = useSystemInfo()
  // Loads them right after signing in, and keeps them for all pages.
  const { loaded: optionsLoaded } = useRouterOptions()
  const exists = usePageExists()
  const hostname = systemInfoQuery.data?.hostname ?? DEFAULT_DOCUMENT_TITLE
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  useSearchShortcut(() => setSearching(true))
  const hasSidebar = useMediaQuery('(min-width: 64rem)')

  // Every navigation closes the drawer. The key also changes when the
  // open page is chosen again.
  const [prevKey, setPrevKey] = useState(location.key)
  if (location.key !== prevKey) {
    setPrevKey(location.key)
    setMenuOpen(false)
  }

  const isPage = exists(location.pathname)
  const page =
    (isPage !== false &&
      menuItems.find(({ to }) => matchPath({ path: to, end: to === '/' }, location.pathname) && exists(to))?.label) ||
    'Page not found'

  useEffect(() => {
    document.title = `${page} · ${hostname}`
    return () => {
      document.title = DEFAULT_DOCUMENT_TITLE
    }
  }, [page, hostname])

  const loader = <Loader size="sm" role="status" aria-label="Loading" mx={24} my={32} />

  return (
    <div className="flex h-dvh overflow-hidden bg-surface-950">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-accent-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[#fff]"
      >
        Skip to content
      </a>

      <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b border-surface-border bg-surface-900 px-3 py-2 lg:hidden">
        <ActionIcon size="lg" aria-label="Open menu" aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
          <IconMenu2 aria-hidden size={24} stroke={1.75} />
        </ActionIcon>
        <div className="flex min-w-0 items-center gap-2">
          <img src="/logo.svg" alt="" className="h-6 w-6 shrink-0" />
          <span className="truncate font-semibold text-white">{hostname}</span>
        </div>
        <ActionIcon size="lg" aria-label="Search" aria-haspopup="dialog" onClick={() => setSearching(true)}>
          <IconSearch aria-hidden size={22} stroke={1.75} />
        </ActionIcon>
      </div>

      <Drawer
        opened={menuOpen && !hasSidebar}
        onClose={() => setMenuOpen(false)}
        size={288}
        title={
          <>
            <VisuallyHidden>Menu</VisuallyHidden>
            <MenuHeader />
          </>
        }
        closeButtonProps={{ 'aria-label': 'Close' }}
        transitionProps={{ duration: 0 }}
        classNames={{
          header: 'shrink-0 border-b border-surface-border',
          title: 'min-w-0',
          content:
            'flex flex-col motion-safe:transition-[translate] motion-safe:duration-200 motion-safe:starting:-translate-x-full',
          body: 'flex min-h-0 grow flex-col',
        }}
        styles={{ body: { padding: 0 } }}
      >
        <Menu />
      </Drawer>

      <aside className="hidden w-56 shrink-0 flex-col border-r border-surface-border bg-surface-900 lg:flex">
        <div className="shrink-0 border-b border-surface-border px-4 py-3">
          <MenuHeader />
        </div>
        <UnstyledButton
          aria-label="Search"
          aria-haspopup="dialog"
          aria-keyshortcuts={SEARCH_KEYS.aria}
          onClick={() => setSearching(true)}
          className="mx-2 mt-3 flex shrink-0 items-center gap-2 rounded-lg border border-surface-border bg-surface-800 px-3 py-1.5 text-sm text-slate-500 hover:border-surface-600"
        >
          <IconSearch aria-hidden size={16} stroke={1.75} />
          <span className="grow">Search</span>
          <Kbd size="xs">{SEARCH_KEYS.label}</Kbd>
        </UnstyledButton>
        <Menu />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pt-14 lg:pt-0">
        {/* `relative`: hidden texts inside would stretch the whole document. The gutter keeps
            pages in place that need no scroll bar. */}
        <main id="content" tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto outline-none [scrollbar-gutter:stable]">
          <ErrorBoundary pageKey={location.pathname}>
            {/* Only the first page shows the fallback: the router navigates
                in a transition, which keeps the previous page meanwhile. */}
            <Suspense fallback={loader}>
              {isPage === false ? (
                <NotFoundPage />
              ) : isPage === undefined && !optionsLoaded ? (
                loader
              ) : (
                <Outlet />
              )}
            </Suspense>
          </ErrorBoundary>
        </main>

        {/* Below the page, so that it stays where it is when a bar appears. */}
        <NeedsAttention />
        <ConfigWarningsBanner />
        <CommitMessages />
        <PendingChangesBar />
      </div>
      <LiveChartsRecorder />
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
    </div>
  )
}
