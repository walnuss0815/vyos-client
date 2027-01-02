import { Group, Title } from '@mantine/core'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import BackLink from './BackLink'
import InfoTooltip from './InfoTooltip'

/** The place for the button in the header: undefined outside of an area,
 * null until the header is on the page. */
const ActionSlot = createContext<HTMLElement | null | undefined>(undefined)

/** Sets the explanation of the open page, see AreaHelp. */
const PageHelp = createContext<((help: string | undefined) => void) | undefined>(undefined)

interface AreaLayoutProps {
  title: string
  /** Only for what isn't obvious from the title and the tabs. A page can show its
   * own instead, see AreaHelp. */
  help?: string
  /** The page that lists this one, if it isn't in the menu itself. */
  back?: { to: string; label: string }
  /** Left out for an area with a single page. */
  tabs?: { to: string; label: string }[]
}

/** The frame of an area's pages: title, tabs and the open tab's page.
 * It stays in place when the tab changes, so a page puts its main button
 * into the header with AreaAction. */
export default function AreaLayout({ title, help, back, tabs }: AreaLayoutProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [pageHelp, setPageHelp] = useState<string>()
  const shownHelp = pageHelp ?? help
  const nav = useRef<HTMLElement>(null)
  const { pathname } = useLocation()

  const tabAddresses = tabs?.map(({ to }) => to).join()

  // On a phone, the open tab can be outside of the visible part, also when other
  // tabs are added later, such as Upgrades. Not with
  // scrollIntoView: the Tab key would continue from the open tab, past the
  // "Skip to content" link.
  useEffect(() => {
    const tab = nav.current?.querySelector('[aria-current="page"]')?.getBoundingClientRect()
    if (!nav.current || !tab) return
    const bar = nav.current.getBoundingClientRect()
    nav.current.scrollLeft += tab.left + tab.width / 2 - (bar.left + bar.width / 2)
  }, [pathname, tabAddresses])

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6">
      <header className="mb-4">
        {back && <BackLink {...back} />}
        <Group justify="space-between" gap="xs" mb="xs" mih={30}>
          <Group gap={6} wrap="nowrap">
            <Title order={1} size="h3">
              {title}
            </Title>
            {shownHelp && <InfoTooltip text={shownHelp} />}
          </Group>
          <div ref={setSlot} />
        </Group>
        {/* Links, not Mantine's Tabs: those are for panels within a page.
            The line below them is a shadow, because a border is rounded to whole pixels of
            the screen: at a zoom of 125%, tabs that overlap it would stick out of the
            bar, and it would scroll vertically. */}
        {tabs && (
          <nav ref={nav} aria-label={title} className="overflow-x-auto">
            <div className="flex min-w-fit gap-1 shadow-[inset_0_-1px_var(--color-surface-border)] sm:min-w-0 sm:flex-wrap">
              {tabs.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) =>
                    `mantine-focus-auto border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition focus-visible:-outline-offset-2 ${
                      isActive
                        ? 'border-accent-500 text-accent-500'
                        : 'border-transparent text-slate-400 hover:border-surface-600 hover:text-slate-200'
                    }`
                  }
                >
                  {tab.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>

      <ActionSlot value={slot}>
        <PageHelp value={setPageHelp}>
          <Outlet />
        </PageHelp>
      </ActionSlot>
    </div>
  )
}

/** Shows a page's main button in the header of its area, or in place if
 * the page has no area. */
export function AreaAction({ children }: { children: ReactNode }) {
  const slot = useContext(ActionSlot)
  if (slot === undefined) return children
  return slot && createPortal(children, slot)
}

/** The explanation of a page, behind the "i" icon at the title of its area. It
 * replaces that of the area while the page is open. In place if the page has no
 * area. */
export function AreaHelp({ text }: { text: string }) {
  const setHelp = useContext(PageHelp)
  useLayoutEffect(() => {
    setHelp?.(text)
    return () => setHelp?.(undefined)
  }, [setHelp, text])
  return setHelp ? null : <InfoTooltip text={text} />
}
