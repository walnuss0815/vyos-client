import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImageInstall, InstalledImage, SystemImage, SystemImageMigration } from '../../lib/vyosApi'
import ImagesPage from '../../pages/system/ImagesPage'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { useVyosUpdateStore } from '../../store/vyosUpdate'
import { server } from '../../test/mocks/server'
import { optionTree, renderWithProviders } from '../../test/testUtils'

const OLD = '2026.02'
const NEW = '2026.11'
const ISO = 'https://example.com/vyos-2026.11-generic-amd64.iso'
const GO_BACK = ['system', 'option', 'reboot-on-upgrade-failure']
const INSTALLED = { message: 'Signature is valid', name: NEW, signatureValid: true, isDefaultBoot: false }

/** What the app answers, and what it was asked to do. */
let router: {
  images: SystemImage[]
  install: ImageInstall | null
  system: object
  options: string[]
  unsaved: boolean
  otherVersion: boolean
  /** Of the copy in the new image. */
  lines: { added: boolean; words: string[] }[]
  migration: SystemImageMigration
  offered: string
  uptime: string
  down: boolean
  calls: string[]
}
let user: ReturnType<typeof userEvent.setup>

const image = (name: string, flags: Partial<SystemImage> = {}) => ({ name, isDefaultBoot: false, isRunning: false, ...flags })
const since = () => new Date().toISOString()
const button = (name: string) => screen.findByRole('button', { name })
const click = async (name: string) => user.click(await button(name))
const confirm = async (name: string) => user.click(within(await screen.findByRole('dialog')).getByRole('button', { name }))
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const setDefault = (name: string) => {
  router.images = router.images.map((i) => ({ ...i, isDefaultBoot: i.name === name }))
}
const boot = (name: string) => {
  router.images = router.images.map((i) => ({ ...i, isRunning: i.name === name }))
  router.uptime = '20s'
  router.down = false
}
const answer = (call: string, body: object = {}, status = 200) => {
  router.calls.push(call)
  return HttpResponse.json(body, { status })
}

function finishInstall(result: Partial<InstalledImage> = {}) {
  router.images = [image(NEW), ...router.images]
  router.install = { since: since(), running: false, result: { ...INSTALLED, ...result } }
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  user = userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync })
  localStorage.clear()
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [] })
  useVyosUpdateStore.setState({ restart: null, address: '' })
  router = {
    images: [image(OLD, { isDefaultBoot: true, isRunning: true })],
    install: null,
    system: { 'update-check': { url: 'https://example.com/version.json' } },
    options: [GO_BACK.join(' '), 'system update-check url', 'system update-check auto-check'],
    unsaved: false,
    otherVersion: false,
    lines: [],
    migration: { lines: [], configLoaded: true },
    offered: NEW,
    uptime: '3w 2d',
    down: false,
    calls: [],
  }
  server.use(
    http.all('/api/*', () => (router.down ? HttpResponse.error() : undefined)),
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: OLD })),
    http.get('/api/config/options', () => HttpResponse.json({ version: OLD, options: optionTree(router.options), updateCheckSafe: true })),
    http.get('/api/config/tree', () => HttpResponse.json({ data: router.system })),
    http.get('/api/system/images', () => HttpResponse.json({ images: router.images, install: router.install })),
    http.get('/api/system/images/changes', ({ request }) => {
      const isRunning = new URL(request.url).searchParams.get('name') === OLD
      return HttpResponse.json({ lines: isRunning ? [] : router.lines, unsavedChanges: router.unsaved, otherVersion: !isRunning && router.otherVersion })
    }),
    http.get('/api/system/images/migration', () => HttpResponse.json(router.migration)),
    http.get('/api/system/resources', () => HttpResponse.json({ uptime: { uptime: router.uptime } })),
    http.post('/api/system/images/check-update', () => HttpResponse.json({ installed: OLD, offered: router.offered, url: ISO })),
    http.post('/api/config/commit', async ({ request }) => answer(`commit ${JSON.stringify(((await request.json()) as { ops: unknown }).ops)}`)),
    http.post('/api/config/save', () => {
      router.unsaved = false
      return answer('save')
    }),
    http.post('/api/system/images', async ({ request }) => {
      finishInstall()
      return answer(`install ${((await request.json()) as { url: string }).url}`, INSTALLED)
    }),
    http.delete('/api/system/images', ({ request }) => {
      const name = new URL(request.url).searchParams.get('name')
      router.images = router.images.filter((i) => i.name !== name)
      return answer(`delete ${name}`, { message: '' })
    }),
    http.put('/api/system/images/default', async ({ request }) => {
      const { name } = (await request.json()) as { name: string }
      setDefault(name)
      return answer(`default ${name}`, { message: '' })
    }),
    http.post('/api/system/reboot', () => {
      router.down = true
      router.calls.push('reboot')
      return new HttpResponse(null, { status: 204 })
    }),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

const open = () => renderWithProviders(<ImagesPage />)

describe('check', () => {
  it.each([
    ['2025.11', /2025\.11 is older than 2026\.02/],
    ['2026.12.24-0014-rolling', /from Stream to rolling/],
  ])('warns about %s, but allows it', async (offered, warning) => {
    router.offered = offered
    open()
    await click('Check for updates')
    expect(await screen.findByText(warning)).toBeInTheDocument()
    await click('Install this version')
    expect(await screen.findByRole('heading', { name: /Step 2 of 5/ })).toHaveFocus()
  })

  it('calls the button "Try again" after an error', async () => {
    server.use(http.post('/api/system/images/check-update', () => HttpResponse.json({ error: 'no route' }, { status: 422 })))
    open()
    await click('Check for updates')
    expect(await button('Try again')).toBeInTheDocument()
  })
})

async function prepare() {
  const view = open()
  await click('Install image')
  await fillAddress()
  return view
}
async function fillAddress() {
  const field = await screen.findByRole('textbox', { name: 'Address of the ISO file' })
  await user.clear(field)
  await user.click(field)
  await user.paste(ISO)
}

describe('prepare', () => {
  it('works with an own address and without an update address', async () => {
    router.system = {}
    await prepare()
    await click('Install')
    expect(await screen.findByRole('heading', { name: /Step 4 of 5/ })).toHaveFocus()
    expect(router.calls.at(-1)).toBe(`install ${ISO}`)
  })

  it('sets and saves the automatic way back before the install', async () => {
    await prepare()
    expect(screen.getByRole('checkbox', { name: /Go back by itself/ })).toBeChecked()
    await click('Install')
    await screen.findByRole('heading', { name: /Step 4 of 5/ })
    expect(router.calls).toEqual([
      `commit ${JSON.stringify([{ op: 'set', path: GO_BACK, value: '10' }])}`,
      'save',
      `install ${ISO}`,
    ])
  })

  it('leaves the way back alone if it is unwanted, set, or missing', async () => {
    const first = await prepare()
    await user.click(screen.getByRole('checkbox', { name: /Go back by itself/ }))
    await click('Install')
    await screen.findByRole('heading', { name: /Step 4 of 5/ })
    expect(router.calls).toEqual([`install ${ISO}`])
    first.unmount()

    router.install = null
    router.images = [image(OLD, { isDefaultBoot: true, isRunning: true })]
    router.system = { option: { 'reboot-on-upgrade-failure': '5' } }
    const second = await prepare()
    expect(await screen.findByText(/goes back to 2026\.02 after 5 minutes/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Go back by itself/ })).not.toBeInTheDocument()
    second.unmount()

    router.system = {}
    router.options = ['system update-check url']
    await prepare()
    expect(await screen.findByText(/doesn't go back by itself/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Go back by itself/ })).not.toBeInTheDocument()
  })

  it('installs nothing if the way back can not be saved', async () => {
    server.use(http.post('/api/config/save', () => HttpResponse.json({ error: 'disk full' }, { status: 500 })))
    await prepare()
    await click('Install')
    const error = await screen.findByText('disk full')
    const backup = screen.getByRole('button', { name: 'Download backup' })
    expect(backup.compareDocumentPosition(error)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByRole('button', { name: 'Install' })).toHaveFocus()
    expect(router.calls.join()).not.toContain('install')
  })

  it('needs unsaved changes to be saved', async () => {
    router.unsaved = true
    await prepare()
    expect(await screen.findByText(/changes that aren't saved/)).toBeInTheDocument()
    expect(await button('Install')).toBeDisabled()
    await click('Save configuration')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Install' })).toBeEnabled())
    expect(router.calls).toEqual(['save'])
  })

  it('neither saves nor installs changes that came after the page was loaded', async () => {
    await prepare()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Install' })).toBeEnabled())
    router.unsaved = true
    await click('Install')
    const reason = await screen.findByText(/changes that aren't saved/)
    expect(router.calls).toEqual([])
    // The button is off now, and can't keep it.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Install' })).toBeDisabled())
    await waitFor(() => expect(document.activeElement).toContainElement(reason))
    expect(document.body).not.toHaveFocus()
    await click('Save configuration')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Install' })).toHaveFocus())
    expect(screen.queryByText(/aren't saved/)).not.toBeInTheDocument()
  })

  it('offers a backup, and says what is not copied', async () => {
    await prepare()
    expect(screen.getByRole('button', { name: 'Download backup' })).toBeInTheDocument()
    expect(screen.getByText(/\/home/)).toBeInTheDocument()
    expect(screen.getByText(/Changes that you save after the install are missing/)).toBeInTheDocument()
    expect(screen.getByText(/can't be reached/)).toBeInTheDocument()
  })

  it('deletes an image of the same version first', async () => {
    router.images.push(image(NEW))
    open()
    await click('Check for updates')
    await click('Install this version')
    expect(await screen.findByText(/2026\.11 is installed already/)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Go back by itself/ }))
    await click('Install')
    await screen.findByRole('heading', { name: /Step 4 of 5/ })
    expect(router.calls).toEqual([`delete ${NEW}`, `install ${ISO}`])
  })
})

describe('install', () => {
  it('shows why it was refused next to the button, and keeps the address', async () => {
    server.use(http.post('/api/system/images', () => answer('install', { error: 'A change with Safe apply waits' }, 409)))
    await prepare()
    await click('Install')
    const error = await screen.findByText('A change with Safe apply waits')
    const field = screen.getByRole('textbox', { name: 'Address of the ISO file' })
    expect(field).toHaveValue(ISO)
    expect(field.compareDocumentPosition(error)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Install' })).toHaveFocus())
  })

  it('watches the list if the answer is lost', async () => {
    server.use(
      http.post('/api/system/images', () => {
        router.install = { since: since(), running: true }
        return new HttpResponse('<html>', { status: 504, headers: { 'Content-Type': 'text/html' } })
      }),
    )
    await prepare()
    await click('Install')
    expect(await screen.findByRole('heading', { name: /Step 3 of 5/ })).toBeInTheDocument()
    await wait(7_000)
    expect(screen.getByRole('heading', { name: /Step 3 of 5/ })).toBeInTheDocument()
    expect(screen.queryByText(/failed/i)).not.toBeInTheDocument()
    finishInstall()
    await wait(4_000)
    expect(await screen.findByRole('heading', { name: /Step 4 of 5/ })).toBeInTheDocument()
  })

  it('shows the error of the newest try', async () => {
    server.use(
      http.post('/api/system/images', () => {
        router.install = { since: '2027-01-02T10:00:00Z', running: false, error: 'No space left' }
        return answer('install', { error: 'No space left' }, 422)
      }),
    )
    await prepare()
    await click('Install')
    expect(await screen.findByText('No space left')).toBeInTheDocument()
    server.use(http.post('/api/system/images', () => answer('install', { error: 'invalid image URL' }, 400)))
    await click('Install')
    expect(await screen.findByText('invalid image URL')).toBeInTheDocument()
    expect(screen.queryByText('No space left')).not.toBeInTheDocument()
  })

  describe('without an answer', () => {
    const noAnswer = /app didn't answer/
    const lose = (effect = () => {}) =>
      server.use(
        http.post('/api/system/images', () => {
          effect()
          return new HttpResponse('<html>', { status: 502, headers: { 'Content-Type': 'text/html' } })
        }),
      )

    it.each([
      ['an earlier install', () => finishInstall()],
      ['no earlier install', () => {}],
    ])('stays at the address after %s', async (_, before) => {
      before()
      lose()
      await prepare()
      await click('Install')
      expect(await screen.findByText(noAnswer)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: /Step 2 of 5/ })).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Address of the ISO file' })).toHaveValue(ISO)
    })

    it('takes no older install for its own if the app has restarted', async () => {
      finishInstall()
      lose(() => (router.install = null))
      await prepare()
      await click('Install')
      expect(await screen.findByText(noAnswer)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: /Step 2 of 5/ })).toBeInTheDocument()
    })

    it('goes on with the install if it shows up later', async () => {
      lose()
      await prepare()
      await click('Install')
      await screen.findByText(noAnswer)
      router.install = { since: since(), running: true }
      await wait(4_000)
      expect(await screen.findByRole('heading', { name: /Step 3 of 5/ })).toBeInTheDocument()
      finishInstall()
      await wait(4_000)
      expect(await screen.findByRole('heading', { name: /Step 4 of 5/ })).toBeInTheDocument()
      expect(screen.queryByText(noAnswer)).not.toBeInTheDocument()

      // The app restarts with the router, and has forgotten the install.
      await click(`Restart into ${NEW}`)
      await confirm('Restart now')
      await screen.findByText(/Waiting for the router/)
      router.install = null
      boot(NEW)
      await wait(4_000)
      await click('Done')
      expect(await screen.findByRole('heading', { name: /Step 1 of 5/ })).toBeInTheDocument()
      expect(screen.queryByText(noAnswer)).not.toBeInTheDocument()
    })
  })

  it('locks the images while its own request is waiting', async () => {
    router.images.push(image('2025.11'))
    server.use(
      http.post('/api/system/images', () => {
        // The first look at the list can be too early.
        setTimeout(() => (router.install = { since: since(), running: true }), 1_000)
        return new Promise<HttpResponse<null>>(() => {})
      }),
    )
    await prepare()
    await click('Install')
    await screen.findByRole('heading', { name: /Step 3 of 5/ })
    await wait(4_000)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Delete image 2025.11' })).toHaveAttribute('aria-disabled', 'true'),
    )
  })

  it('shows one that this page has not started, and one that hangs', async () => {
    router.images.push(image('2025.11'))
    router.install = { since: since(), running: true }
    open()
    expect(await screen.findByText(/You can close this page/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install image' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete image 2025.11' })).toHaveAttribute('aria-disabled', 'true')
    router.install = { ...router.install, error: 'The installer of VyOS hangs' }
    await wait(4_000)
    expect(await screen.findByText('The installer of VyOS hangs')).toBeInTheDocument()
    // The answer asks for a reboot.
    expect(screen.queryByText(/Don't reboot/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Step 3 of 5/ })).toBeInTheDocument()
  })

  it('shows the error of one that ended while the page was closed', async () => {
    router.install = { since: since(), running: false, error: 'The signature next to the ISO file is wrong' }
    open()
    expect(await screen.findByText(/signature next to the ISO file is wrong/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Step 1 of 5/ })).toBeInTheDocument()
  })

  it('never guesses which image is the new one', async () => {
    router.images.push(image(NEW), image('2026.03'))
    router.install = { since: since(), running: false, error: "It isn't certain which one of the list that is" }
    open()
    expect(await screen.findByText(/isn't certain which one of the list/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Restart into/ })).not.toBeInTheDocument()
  })
})

describe('restart', () => {
  const into = `Restart into ${NEW}`

  it('changes nothing on the router before the click', async () => {
    finishInstall()
    open()
    await click(into)
    await screen.findByRole('dialog')
    expect(router.calls).toEqual([])
  })

  it('shows the changes since the install, and installs again after deleting the image', async () => {
    await prepare()
    await user.click(screen.getByRole('checkbox', { name: /Go back by itself/ }))
    await click('Install')
    await screen.findByRole('heading', { name: /Step 4 of 5/ })
    router.lines = [{ added: true, words: ['system', 'domain-name', 'new.example'] }]
    await wait(11_000)
    expect(await screen.findByText(/system domain-name new\.example/)).toBeInTheDocument()
    expect(screen.getByText(/These changes are missing in 2026\.11/)).toBeInTheDocument()
    expect(await button('Install again')).not.toHaveAttribute('data-variant', 'default')
    expect(await button(into)).toHaveAttribute('data-variant', 'default')

    setDefault(NEW)
    router.calls = []
    await click('Install again')
    expect(await screen.findByRole('textbox', { name: 'Address of the ISO file' })).toHaveValue(ISO)
    await user.click(screen.getByRole('checkbox', { name: /Go back by itself/ }))
    await click('Install')
    await screen.findByRole('heading', { name: /Step 4 of 5/ })
    // VyOS doesn't delete the default image.
    expect(router.calls).toEqual([`default ${OLD}`, `delete ${NEW}`, `install ${ISO}`])
  })

  it('does not take what the new version has converted for missing changes', async () => {
    router.lines = [{ added: true, words: ['interfaces', 'ethernet', 'eth0', 'hw-id', '52:54:00:12:34:56'] }]
    router.otherVersion = true
    finishInstall()
    open()
    expect(await screen.findByText(/written by another version of VyOS\. These differences can come from its conversion.*Installing again replaces it/)).toBeInTheDocument()
    expect(screen.getByText(/eth0 hw-id/)).toBeInTheDocument()
    expect(screen.queryByText(/are missing/)).not.toBeInTheDocument()
    expect(await button('Install again')).toHaveAttribute('data-variant', 'default')
    expect(await button(into)).not.toHaveAttribute('data-variant', 'default')
    await click(into)
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/can be missing in 2026\.11/)).toBeInTheDocument()
  })

  it('tells changes that are only not saved apart, and saves them', async () => {
    router.unsaved = true
    finishInstall()
    open()
    expect(await screen.findByText(/changes that aren't saved\. Any restart loses them/)).toBeInTheDocument()
    expect(screen.queryByText(/These changes are missing/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install again' })).not.toBeInTheDocument()
    await click(into)
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/aren't saved are lost/)).toBeInTheDocument()
    expect(dialog.queryByText(/missing in 2026\.11/)).not.toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: 'Cancel' }))

    // The image lacks them all the same.
    router.lines = [{ added: true, words: ['system', 'domain-name', 'new.example'] }]
    await click('Save configuration')
    expect(await screen.findByText(/These changes are missing in 2026\.11/)).toBeInTheDocument()
    expect(router.calls).toEqual(['save'])
    expect(screen.queryByText(/aren't saved/)).not.toBeInTheDocument()
  })

  it('shows why the configuration can not be saved', async () => {
    server.use(http.post('/api/config/save', () => HttpResponse.json({ error: 'disk full' }, { status: 500 })))
    router.unsaved = true
    finishInstall()
    open()
    await click('Save configuration')
    expect(await screen.findByText('disk full')).toBeInTheDocument()
  })

  describe('into an image whose install the app does not remember', () => {
    it('goes on with it, and takes its signature for unknown', async () => {
      router.images.push(image(NEW), image('2025.11'), image('2027.01.01-0014-rolling'))
      router.lines = [{ added: true, words: ['system', 'domain-name', 'new.example'] }]
      open()
      expect(await button('Check for updates')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: /^Continue with/ })).toHaveLength(1)
      await click(`Continue with ${NEW}`)
      expect(await screen.findByRole('heading', { name: /Step 4 of 5/ })).toHaveFocus()
      expect(screen.getByText(/doesn't know whether the signature/)).toBeInTheDocument()
      expect(await screen.findByText(/These changes are missing in 2026\.11/)).toBeInTheDocument()
      await click(into)
      expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restart now' })).toBeDisabled()
      await user.click(screen.getByRole('checkbox', { name: /trust/ }))
      await confirm('Restart now')
      await waitFor(() => expect(router.calls).toEqual([`default ${NEW}`, 'reboot']))
    })

    it('lets the user choose between several, and go back', async () => {
      router.images.push(image(NEW), image('2026.03'))
      router.lines = [{ added: true, words: ['system', 'domain-name', 'new.example'] }]
      useVyosUpdateStore.setState({ address: ISO })
      open()
      await click('Continue with 2026.03')
      expect(await button('Restart into 2026.03')).toBeInTheDocument()
      // The address of the last install can be that of the other one.
      await click('Install again')
      expect(screen.getByRole('textbox', { name: 'Address of the ISO file' })).toHaveValue('')
      await click('Cancel')
      await click('Cancel')
      await click(`Continue with ${NEW}`)
      expect(await button(into)).toBeInTheDocument()
    })
  })

  describe('"Install again" after a reload', () => {
    const again = async () => {
      router.lines = [{ added: true, words: ['system', 'domain-name', 'new.example'] }]
      router.system = { option: { 'reboot-on-upgrade-failure': '5' }, 'update-check': { url: 'https://example.com/version.json' } }
      finishInstall()
      open()
      await click('Install again')
      expect(await screen.findByText(/doesn't know anymore where 2026\.11 came from/)).toBeInTheDocument()
      expect(screen.getByText('Enter the address of the ISO file.')).toBeInTheDocument()
      await click('Check for updates')
      await click('Use this version')
      expect(screen.getByRole('textbox', { name: 'Address of the ISO file' })).toHaveValue(ISO)
      expect(screen.queryByText('Enter the address of the ISO file.')).not.toBeInTheDocument()
    }

    it('takes the address from the update check', async () => {
      await again()
      expect(screen.getByText(/2026\.11 is installed already/)).toBeInTheDocument()
      await click('Install')
      await waitFor(() => expect(router.calls).toEqual([`delete ${NEW}`, `install ${ISO}`]))
    })

    it('keeps the image if another version is offered, also when it is tried again', async () => {
      router.offered = '2027.01'
      server.use(http.post('/api/system/images', () => answer('install', { error: 'No space left' }, 422)))
      await again()
      expect(screen.queryByText(/is installed already/)).not.toBeInTheDocument()
      await click('Install')
      expect(await screen.findByText('No space left')).toBeInTheDocument()
      await click('Install')
      await waitFor(() => expect(router.calls).toEqual(['install', 'install']))
    })
  })

  describe('the address of the last install', () => {
    const OTHER = 'https://example.com/vyos-2027.01-generic-amd64.iso'
    const askForOther = async () => {
      router.system = { option: { 'reboot-on-upgrade-failure': '5' } }
      router.lines = [{ added: true, words: ['system', 'domain-name', 'new.example'] }]
      await prepare()
      await click('Install')
      await screen.findByRole('heading', { name: /Step 4 of 5/ })
      await click('Install image')
      const field = await screen.findByRole('textbox', { name: 'Address of the ISO file' })
      await user.click(field)
      await user.paste(OTHER)
    }
    const again = async () => {
      await click('Install again')
      return screen.findByRole('textbox', { name: 'Address of the ISO file' })
    }

    it('stays if the next install is refused', async () => {
      await askForOther()
      server.use(http.post('/api/system/images', () => answer('install', { error: 'not now' }, 409)))
      await click('Install')
      await screen.findByText('not now')
      await click('Cancel')
      expect(await again()).toHaveValue(ISO)
    })

    it('changes if only the answer of the next one is lost', async () => {
      await askForOther()
      server.use(
        http.post('/api/system/images', () => {
          finishInstall({ name: '2027.01' })
          router.images = router.images.map((i, n) => (n === 0 ? { ...i, name: '2027.01' } : i))
          return new HttpResponse('<html>', { status: 502, headers: { 'Content-Type': 'text/html' } })
        }),
      )
      await click('Install')
      await button('Restart into 2027.01')
      expect(await again()).toHaveValue(OTHER)
    })
  })

  it('stops if the configuration has changed since it was compared', async () => {
    finishInstall()
    open()
    await screen.findByText(/has all saved changes/)
    await click(into)
    router.lines = [{ added: true, words: ['system', 'domain-name', 'new.example'] }]
    await confirm('Restart now')
    expect(await screen.findByText(/changed in the meantime/)).toBeInTheDocument()
    expect(router.calls).toEqual([])
  })

  it('shows what the app adds to the answer of VyOS, also with a valid signature', async () => {
    finishInstall({ warning: `2025.11 was the default boot image before. Now it is ${OLD}, the version that runs.` })
    open()
    expect(await screen.findByText(/2025\.11 was the default boot image before/)).toBeInTheDocument()
  })

  it('folds what the installer said, unless the signature is not valid', async () => {
    finishInstall({ message: 'Downloading...\nSignature is valid' })
    const view = open()
    const fold = await button('Output of the installer')
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/Downloading/)).not.toBeInTheDocument()
    await user.click(fold)
    expect(screen.getByText(/Downloading/)).toBeInTheDocument()
    view.unmount()

    router.install = null
    finishInstall({ message: 'Could not download minisig signature', signatureValid: false })
    open()
    expect(await screen.findByText(/Could not download minisig/)).toBeInTheDocument()
  })

  it('offers no restart before the configuration is compared', async () => {
    let compare = () => {}
    server.use(
      http.get('/api/system/images/changes', async () => {
        await new Promise<void>((resolve) => (compare = resolve))
        return HttpResponse.json({ lines: [], unsavedChanges: false })
      }),
    )
    finishInstall()
    open()
    await screen.findByText(/signature: it is valid/)
    await wait(1_000)
    expect(screen.queryByRole('button', { name: into })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install again' })).not.toBeInTheDocument()
    compare()
    expect(await button(into)).toBeInTheDocument()
  })

  it('needs a second confirmation without a valid signature', async () => {
    finishInstall({ signatureValid: false })
    open()
    expect(await screen.findByText(/didn't confirm the signature/)).toBeInTheDocument()
    await click(into)
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByRole('button', { name: 'Restart now' })).toBeDisabled()
    await user.click(dialog.getByRole('checkbox', { name: /trust/ }))
    await confirm('Restart now')
    await waitFor(() => expect(router.calls).toEqual([`default ${NEW}`, 'reboot']))
  })

  it('does not reboot if the default can not be switched', async () => {
    server.use(http.put('/api/system/images/default', () => HttpResponse.json({ error: 'no space left' }, { status: 422 })))
    finishInstall()
    open()
    await click(into)
    await confirm('Restart now')
    expect(await screen.findByText('no space left')).toBeInTheDocument()
    expect(router.calls).toEqual([])
  })

  it('says what the next reboot starts if the reboot is refused, and can take it back', async () => {
    server.use(http.post('/api/system/reboot', () => answer('reboot', { error: 'not now' }, 422)))
    finishInstall()
    open()
    await click(into)
    await confirm('Restart now')
    expect(await screen.findByText(/Waiting for the router/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Step 4 of 5/ })).toHaveFocus()
    await wait(70_000)
    expect(await screen.findByText(/The router didn't restart: not now/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: into })).not.toBeInTheDocument()
    expect(screen.getByText(/It starts 2026\.11 with the next reboot/)).toBeInTheDocument()
    await click(`Stay on ${OLD}`)
    await waitFor(() => expect(screen.queryByText(/with the next reboot/)).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('heading', { name: /Step 4 of 5/ })).toHaveFocus())
    expect(router.calls).toEqual([`default ${NEW}`, 'reboot', `default ${OLD}`])
    expect(await screen.findByRole('heading', { name: /Step 4 of 5/ })).toBeInTheDocument()
  })

  it('asks and compares again when a refused restart is tried again', async () => {
    server.use(http.post('/api/system/reboot', () => answer('reboot', { error: 'not now' }, 422)))
    finishInstall({ signatureValid: false })
    router.images = router.images.map((i) => ({ ...i, isDefaultBoot: i.name === NEW }))
    useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now() - 120_000 } })
    open()
    await click('Try again')
    await click(into)
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restart now' })).toBeDisabled()
    expect(router.calls).toEqual([])
  })

  it('takes an error for no answer if the router restarts all the same', async () => {
    server.use(http.post('/api/system/reboot', () => answer('reboot', { error: 'failed' }, 422)))
    finishInstall()
    open()
    await click(into)
    await confirm('Restart now')
    // It answers until its services are stopped.
    await wait(20_000)
    expect(screen.getByText(/Waiting for the router/)).toBeInTheDocument()
    router.down = true
    await wait(70_000)
    expect(screen.getByText(/Waiting for the router/)).toBeInTheDocument()
    boot(NEW)
    await wait(4_000)
    expect(await screen.findByText(`The router runs ${NEW} now.`)).toBeInTheDocument()
  })

  it('never shows the list from before the restart', async () => {
    finishInstall()
    open()
    await click(into)
    await confirm('Restart now')
    await screen.findByText(/Waiting for the router/)
    boot(NEW)
    let asked = 0
    server.use(
      http.get('/api/system/images', () =>
        asked++ === 0
          ? HttpResponse.json({ images: router.images, install: null })
          : HttpResponse.json({ error: 'busy' }, { status: 502 }),
      ),
    )
    await wait(4_000)
    expect(await screen.findByText(`The router runs ${NEW} now.`)).toBeInTheDocument()
    await waitFor(() => expect(asked).toBeGreaterThan(1))
    expect(screen.getByText(`The router runs ${NEW} now.`)).toBeInTheDocument()
  })

  it('notices a restart that comes after it seemed to be refused', async () => {
    finishInstall()
    open()
    await click(into)
    await confirm('Restart now')
    await screen.findByText(/Waiting for the router/)
    router.down = false
    await wait(70_000)
    expect(await screen.findByText(/The router didn't restart/)).toBeInTheDocument()
    router.down = true
    await wait(60_000)
    boot(NEW)
    await wait(4_000)
    expect(await screen.findByText(`The router runs ${NEW} now.`)).toBeInTheDocument()
  })

  it('shows the result also after a new login, and the way back', async () => {
    router.migration = {
      time: '2027-01-02 10:00:00', fromVersion: OLD, toVersion: NEW, configLoaded: true,
      lines: [{ added: false, words: ['service', 'ssh', 'old-option'] }],
    }
    finishInstall()
    const view = open()
    await click(into)
    await confirm('Restart now')
    await screen.findByText(/Waiting for the router/)
    view.unmount()
    await useVyosUpdateStore.persist.rehydrate()
    await wait(60_000)

    boot(NEW)
    open()
    await wait(3_000)
    expect(await screen.findByText(`The router runs ${NEW} now.`)).toBeInTheDocument()
    expect(await screen.findByText(/service ssh old-option/)).toBeInTheDocument()

    router.calls = []
    await click(`Go back to ${OLD}`)
    expect(await screen.findByRole('dialog')).toHaveTextContent(/since the install are missing/)
    await confirm('Restart now')
    await waitFor(() => expect(router.calls).toEqual([`default ${OLD}`, 'reboot']))
    boot(OLD)
    await wait(4_000)
    expect(await screen.findByText(`The router runs ${OLD} now.`)).toBeInTheDocument()
    await click('Done')
    expect(await screen.findByRole('heading', { name: /Step [14] of 5/ })).toBeInTheDocument()
  })

  it('does not show what an older update has changed', async () => {
    router.migration = { fromVersion: '2025.11', toVersion: OLD, configLoaded: true, lines: [{ added: true, words: ['older'] }] }
    router.images = [image(NEW, { isDefaultBoot: true, isRunning: true }), image(OLD)]
    useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now(), done: true } })
    open()
    expect(await screen.findByText(/can't tell which settings VyOS changed/)).toBeInTheDocument()
    expect(screen.queryByText(/had to change no settings/)).not.toBeInTheDocument()
    expect(screen.queryByText(/older/)).not.toBeInTheDocument()
  })

  it.each([
    ['had nothing to change', NEW, /had to change no settings/],
    ['did not finish', OLD, /can't tell which settings VyOS changed/],
  ])('tells a migration that %s', async (_, toVersion, text) => {
    router.migration = { time: '2027-01-02 10:00:00', fromVersion: OLD, toVersion, configLoaded: true, lines: [] }
    router.images = [image(NEW, { isDefaultBoot: true, isRunning: true }), image(OLD)]
    useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now(), done: true } })
    open()
    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('says that VyOS went back by itself', async () => {
    finishInstall()
    open()
    await click(into)
    await confirm('Restart now')
    await screen.findByText(/Waiting for the router/)
    await wait(400_000)
    setDefault(OLD)
    boot(OLD)
    await wait(4_000)
    expect(await screen.findByText(/The router restarted, but runs 2026\.02/)).toBeInTheDocument()
  })

  it('goes on watching while the configuration is not loaded completely', async () => {
    router.migration = { lines: [], configLoaded: false }
    router.images = [image(NEW, { isDefaultBoot: true, isRunning: true }), image(OLD)]
    useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now(), done: true } })
    open()
    expect(await screen.findByText(/couldn't load the whole configuration/)).toBeInTheDocument()
    setDefault(OLD)
    boot(OLD)
    await wait(11_000)
    expect(await screen.findByText(/The router restarted, but runs 2026\.02/)).toBeInTheDocument()
  })

  // VyOS says that the configuration is loaded even then.
  it('notices that VyOS has given up the new version, and then that it went back', async () => {
    router.system = { option: { 'reboot-on-upgrade-failure': '5' } }
    router.images = [image(NEW, { isDefaultBoot: true, isRunning: true }), image(OLD)]
    useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now(), done: true } })
    open()
    expect(await screen.findByText(/whole configuration is loaded/)).toBeInTheDocument()
    expect(screen.queryByText(/with the next reboot/)).not.toBeInTheDocument()
    setDefault(OLD)
    await wait(11_000)
    expect(await screen.findByText(/If the update has failed, VyOS restarts into 2026\.02 by itself within 5 minutes/)).toBeInTheDocument()
    expect(screen.queryByText(`The router runs ${NEW} now.`)).not.toBeInTheDocument()
    router.down = true
    await wait(60_000)
    boot(OLD)
    await wait(11_000)
    expect(await screen.findByText(/The router restarted, but runs 2026\.02/)).toBeInTheDocument()
  })

  it('comes back to the result if the way back is refused', async () => {
    server.use(http.post('/api/system/reboot', () => answer('reboot', { error: 'not now' }, 422)))
    router.images = [image(NEW, { isDefaultBoot: true, isRunning: true }), image(OLD)]
    useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now() - 600_000, done: true } })
    open()
    await click(`Go back to ${OLD}`)
    await confirm('Restart now')
    await wait(70_000)
    await click('Try again')
    expect(await screen.findByRole('heading', { name: /Step 5 of 5/ })).toBeInTheDocument()
    expect(screen.getByText(/runs 2026\.11 now, but starts 2026\.02 with the next reboot/)).toBeInTheDocument()
    router.calls = []
    await click(`Go back to ${OLD}`)
    await confirm('Restart now')
    await waitFor(() => expect(router.calls).toEqual(['reboot']))
  })

  describe('while VyOS is still starting', () => {
    beforeEach(() => {
      router.images = [image(NEW, { isDefaultBoot: true, isRunning: true }), image(OLD)]
      useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now(), done: true } })
    })

    it('shows no error for a file that can not be read yet', async () => {
      let asked = 0
      server.use(
        http.get('/api/system/images/migration', () =>
          ++asked < 4
            ? HttpResponse.json({ error: 'VyOS could not show config.boot' }, { status: 502 })
            : HttpResponse.json(router.migration),
        ),
      )
      open()
      await screen.findByText(`The router runs ${NEW} now.`)
      while (asked < 4) {
        await wait(1_000)
        expect(screen.queryByText(/Failed to load/)).not.toBeInTheDocument()
      }
      expect(await screen.findByText(/whole configuration is loaded/)).toBeInTheDocument()
    })

    it('shows an error that stays', async () => {
      server.use(http.get('/api/system/images/migration', () => HttpResponse.json({ error: 'no answer' }, { status: 502 })))
      open()
      await wait(40_000)
      expect(await screen.findByText(/Failed to load what the restart has changed. no answer/)).toBeInTheDocument()
    })

    it('reads the settings again once they are loaded', async () => {
      router.migration = { lines: [], configLoaded: null }
      open()
      expect(await screen.findByText(/still loading its configuration/)).toBeInTheDocument()
      expect(screen.queryByText(/within 5 minutes/)).not.toBeInTheDocument()
      router.system = { option: { 'reboot-on-upgrade-failure': '5' } }
      router.migration = { lines: [], configLoaded: true }
      await wait(11_000)
      expect(await screen.findByText(/goes back to 2026\.02 within 5 minutes/)).toBeInTheDocument()
    })
  })

  describe('with the old version as the default', () => {
    const byItself = /by itself/
    beforeEach(() => {
      router.images = [image(NEW, { isRunning: true }), image(OLD, { isDefaultBoot: true })]
      useVyosUpdateStore.setState({ restart: { from: OLD, fromVersion: OLD, to: NEW, since: Date.now(), done: true } })
    })

    it('announces no restart if VyOS does not go back by itself', async () => {
      open()
      expect(await screen.findByText(/runs 2026\.11 now, but starts 2026\.02 with the next reboot/)).toBeInTheDocument()
      expect(await screen.findByText(/whole configuration is loaded/)).toBeInTheDocument()
      expect(screen.queryByText(byItself)).not.toBeInTheDocument()
      expect(screen.queryByText(/failed/)).not.toBeInTheDocument()
    })

    it('takes a switch in the app for no failure', async () => {
      router.system = { option: { 'reboot-on-upgrade-failure': '5' } }
      setDefault(NEW)
      open()
      await screen.findByText(`The router runs ${NEW} now.`)
      await click(`Set as default boot image ${OLD}`)
      await screen.findByText(/has all saved changes/)
      await user.click(screen.getByRole('checkbox', { name: /trust/ }))
      await confirm('Set as default boot')
      expect(await screen.findByText(/runs 2026\.11 now, but starts 2026\.02 with the next reboot/)).toBeInTheDocument()
      expect(screen.queryByText(byItself)).not.toBeInTheDocument()
      expect(screen.queryByText(/failed/)).not.toBeInTheDocument()

      // From here on, it can be VyOS again.
      await click(`Set as default boot image ${NEW}`)
      await confirm('Set as default boot')
      await screen.findByText(`The router runs ${NEW} now.`)
      setDefault(OLD)
      await wait(11_000)
      expect(await screen.findByText(/If the update has failed/)).toBeInTheDocument()
    })
  })

  it('offers to look again if the router stays away', async () => {
    finishInstall()
    open()
    await click(into)
    await confirm('Restart now')
    await screen.findByText(/Waiting for the router/)
    await wait(21 * 60_000)
    expect(await screen.findByText(/doesn't answer/)).toBeInTheDocument()
    boot(NEW)
    await click('Look again')
    await wait(3_000)
    expect(await screen.findByText(`The router runs ${NEW} now.`)).toBeInTheDocument()
  })
})
