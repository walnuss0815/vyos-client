import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lazyPage } from '../lib/lazyPage'
import { renderWithProviders } from '../test/testUtils'
import AreaLayout, { AreaAction, AreaHelp } from './AreaLayout'

const tabs = [
  { to: '/area/one', label: 'One' },
  { to: '/area/two', label: 'Two' },
]

function FirstPage() {
  return (
    <>
      <AreaAction>
        <button>Add one</button>
      </AreaAction>
      <p>First page</p>
    </>
  )
}

function renderArea(SecondPage = lazyPage(async () => ({ default: () => <p>Second page</p> }))) {
  renderWithProviders(
    <Suspense fallback="Loading…">
      <Routes>
        <Route path="/area" element={<AreaLayout title="Area" help="Some help." tabs={tabs} />}>
          <Route path="one" element={<FirstPage />} />
          <Route path="two" element={<SecondPage />} />
        </Route>
      </Routes>
    </Suspense>,
    { route: '/area/one' },
  )
}

afterEach(() => vi.restoreAllMocks())

describe('AreaLayout', () => {
  it('shows title, help and tabs as links, and marks the open tab', () => {
    renderArea()

    expect(screen.getByRole('heading', { level: 1, name: 'Area' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Some help.' })).toBeInTheDocument()
    const nav = within(screen.getByRole('navigation', { name: 'Area' }))
    expect(nav.getByRole('link', { name: 'One' })).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('link', { name: 'Two' })).not.toHaveAttribute('aria-current')
  })

  it("puts the page's button into the header, but only while that page is open", async () => {
    const user = userEvent.setup()
    renderArea()

    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Add one' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Two' }))
    expect(await screen.findByText('Second page')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add one' })).not.toBeInTheDocument()
  })

  it('keeps the header in place while the next page is downloaded', async () => {
    const user = userEvent.setup()
    let finish: (page: { default: () => React.ReactNode }) => void = () => {}
    renderArea(lazyPage(() => new Promise((resolve) => (finish = resolve))))
    const heading = screen.getByRole('heading', { name: 'Area' })

    await user.click(screen.getByRole('link', { name: 'Two' }))
    expect(heading).toBeVisible()
    expect(screen.getByRole('button', { name: 'Add one' })).toBeVisible()

    finish({ default: () => <p>Second page</p> })
    expect(await screen.findByText('Second page')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Area' })).toBe(heading)
  })

  it('scrolls the open tab to the middle if the tabs are cut off', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.textContent === 'One' ? new DOMRect(500, 0, 60, 38) : new DOMRect(16, 0, 300, 38)
    })
    renderArea()
    expect(screen.getByRole('navigation', { name: 'Area' }).scrollLeft).toBe(364)
  })
})

describe('AreaAction', () => {
  it('shows the button in place on a page without an area', () => {
    renderWithProviders(<FirstPage />)
    expect(screen.getByRole('button', { name: 'Add one' })).toBeInTheDocument()
  })
})

it('scrolls to the open tab again when a tab is added later', () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.textContent === 'Two') return new DOMRect(this.parentElement?.childElementCount === 3 ? 500 : 200, 0, 60, 38)
    return new DOMRect(16, 0, 300, 38)
  })
  const area = (shown: typeof tabs) => <AreaLayout title="Area" tabs={shown} />
  const { rerender } = renderWithProviders(area(tabs), { route: '/area/two' })
  const nav = screen.getByRole('navigation', { name: 'Area' })
  expect(nav.scrollLeft).toBe(64)

  rerender(area([tabs[0], { to: '/area/new', label: 'New' }, tabs[1]]))
  expect(nav.scrollLeft).toBe(428)
})

describe('AreaHelp', () => {
  it('replaces the help of the area while its page is open', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/area" element={<AreaLayout title="Area" help="Some help." tabs={tabs} />}>
          <Route path="one" element={<AreaHelp text="Help of one." />} />
          <Route path="two" element={<p>Second page</p>} />
        </Route>
      </Routes>,
      { route: '/area/one' },
    )
    const help = () => within(screen.getByRole('banner')).getAllByRole('button').map((icon) => icon.getAttribute('aria-label'))
    expect(help()).toEqual(['Help of one.'])
    await userEvent.click(screen.getByRole('link', { name: 'Two' }))
    expect(help()).toEqual(['Some help.'])
  })
})
