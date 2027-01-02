import { Alert, Anchor, Button, Group, Stack, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { INSTALL_MS, useSystemImages } from '../../hooks/useSystemImages'
import { useWaitUntil } from '../../hooks/useWaitUntil'
import { isLostAnswer, requestErrorText } from '../../lib/api'
import { imagesAfterRestart, RESTART_LIMIT_MS, showRestartResult } from '../../lib/vyosRestart'
import { isNewer } from '../../lib/vyosVersions'
import { addSystemImage, getSystemImages, setDefaultSystemImage, type ImageInstall, type SystemImage } from '../../lib/vyosApi'
import { useVyosUpdateStore, type VyosRestart } from '../../store/vyosUpdate'
import { AreaAction } from '../AreaLayout'
import BusyButton from '../BusyButton'
import Section from '../Section'
import UpdateCheck from './UpdateCheck'
import UpdatePrepare, { type UpdateTarget } from './UpdatePrepare'
import UpdateRestart from './UpdateRestart'
import UpdateResult from './UpdateResult'
import UpdateStep from './UpdateStep'
import UpdateWaiting from './UpdateWaiting'

const HELP =
  'VyOS only compares whether the versions differ. With the address for rolling releases, a Stream router is offered rolling.'

const NO_ANSWER =
  "The app didn't answer, and as far as this page knows, it hasn't started the install. Check your connection, then try again."

interface VyosUpdateProps {
  images: SystemImage[]
  install: ImageInstall | null
  /** The router runs on without the restart that it was asked for. */
  refused: boolean
  onRefused: () => void
}

/** Leads through an update of VyOS. The step follows from what the router and
 * the app say, so it is the same after a reload or in another browser. */
export default function VyosUpdate({ images, install, refused, onRefused }: VyosUpdateProps) {
  const queryClient = useQueryClient()
  const { restart, address } = useVyosUpdateStore()
  const [wanted, setWanted] = useState<UpdateTarget>()
  const [installing, setInstalling] = useState(false)
  const [error, setError] = useState<string>()
  /** An image that is installed already, but not as far as the app remembers. */
  const [chosen, setChosen] = useState<{ name: string }>()
  /** The install whose end the user has seen. */
  const [seen, setSeen] = useState<string>()
  /** A proxy or the browser gave up on the request. That says nothing about the
   * install, so the list counts. Kept, because the app forgets the install when it
   * restarts. */
  const [lost, setLost] = useState<'unknown' | 'started'>()
  if (lost === 'unknown' && install && install.since !== seen) setLost('started')
  const target = lost === 'started' ? undefined : wanted
  useEffect(() => {
    if (lost === 'started' && wanted) useVyosUpdateStore.setState({ address: wanted.address })
  }, [lost, wanted])
  useSystemImages((installing || (lost === 'unknown' && target !== undefined)) && INSTALL_MS)

  const running = images.find(({ isRunning }) => isRunning)?.name
  const ended = install && !install.running && install.since !== seen ? install : undefined
  const result = install?.running ? undefined : install?.result
  const installed = [result, chosen].find((i) => images.some(({ name, isRunning }) => name === i?.name && !isRunning))

  const step = restart
    ? restart.done
      ? 5
      : 4
    : install?.running || installing
      ? 3
      : target
        ? 2
        : installed
          ? 4
          : 1
  const place = restart && step === 4 ? `4 ${refused ? 'refused' : 'waiting'}` : String(step)
  const [first] = useState(place)
  const [moved, setMoved] = useState(false)
  if (place !== first && !moved) setMoved(true)

  function prepare(next: UpdateTarget) {
    setSeen(install?.since)
    setError(undefined)
    setLost(undefined)
    setWanted(next)
  }

  async function startInstall(next: UpdateTarget) {
    // Unknown until it is sure that this one has started, also if the page is left.
    useVyosUpdateStore.setState({ address: '' })
    setSeen(install?.since)
    setError(undefined)
    setLost(undefined)
    setChosen(undefined)
    setInstalling(true)
    try {
      await addSystemImage(next.address)
      useVyosUpdateStore.setState({ address: next.address })
      setWanted(undefined)
    } catch (err) {
      if (isLostAnswer(err)) setLost('unknown')
      else {
        setError(requestErrorText(err))
        useVyosUpdateStore.setState({ address })
      }
      setWanted((t) => t && next)
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['system-images'], exact: true })
      setInstalling(false)
    }
  }

  const newer = images.filter(({ name }) => running && isNewer(running, name))
  const problem = ended?.error ?? (lost === 'unknown' ? NO_ANSWER : error)

  return (
    <Section title="Update VyOS" help={HELP}>
      {!restart && step !== 2 && step !== 3 && (
        <AreaAction>
          <Button onClick={() => prepare({ address: '' })}>Install image</Button>
        </AreaAction>
      )}
      <UpdateStep key={place} number={step} takesFocus={moved}>
        {problem && step === 1 && (
          <Alert color="red" title="There was a problem with the install" className="whitespace-pre-line wrap-anywhere">
            {problem}
          </Alert>
        )}
        {step === 1 && <UpdateCheck onInstall={(url, version) => prepare({ address: url, version })} />}
        {step === 1 && running && newer.length > 0 && (
          <Stack gap="xs" align="flex-start">
            <Text size="sm">Installed already, and newer than {running}:</Text>
            {newer.map(({ name }) => (
              <Button key={name} variant="default" onClick={() => setChosen({ name })}>
                Continue with {name}
              </Button>
            ))}
          </Stack>
        )}
        {step === 2 && target && running && (
          <UpdatePrepare
            target={target}
            images={images}
            running={running}
            problem={problem}
            onInstall={(next) => void startInstall(next)}
            onCancel={() => setWanted(undefined)}
          />
        )}
        {step === 3 && <Installing install={install} running={running} />}
        {step === 4 && !restart && installed && running && (
          <UpdateRestart
            installed={installed}
            running={running}
            next={images.find(({ isDefaultBoot }) => isDefaultBoot)?.name}
            onCancel={installed === chosen ? () => setChosen(undefined) : undefined}
            // The address can be that of another image.
            onInstallAgain={() => prepare({ address: installed === chosen ? '' : address, replaces: installed.name })}
          />
        )}
        {step === 4 &&
          restart &&
          (refused ? (
            <Refused restart={restart} />
          ) : (
            <UpdateWaiting restart={restart} onRefused={onRefused} />
          ))}
        {step === 5 && restart && <UpdateResult restart={restart} images={images} running={running} />}
      </UpdateStep>
    </Section>
  )
}

function Installing({ install, running }: { install: ImageInstall | null; running: string | undefined }) {
  if (install?.running && install.error) {
    return (
      <Alert color="red" className="whitespace-pre-line wrap-anywhere">
        {install.error}{' '}
        <Anchor component={Link} to="/system/power" inherit>
          Go to Power
        </Anchor>
      </Alert>
    )
  }
  return (
    <Stack gap="sm">
      <Text size="sm" role="status">
        VyOS downloads and installs the image. This takes minutes, and VyOS reports no progress. You can close this page:
        the install goes on, and {running ?? 'the version that runs now'} stays the one that the router starts.
      </Text>
      {install?.running && <Text size="sm">Started at {new Date(install.since).toLocaleTimeString()}.</Text>}
      <Text size="sm">Until it is finished, images can't be deleted or set as default boot. Don't reboot the router.</Text>
    </Stack>
  )
}

/** The default is switched already, so leaving it like this needs a decision. */
function Refused({ restart }: { restart: VyosRestart }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const { from, undoes } = restart

  // Services that take long to stop can delay the restart.
  useWaitUntil(restart.since, {
    giveUpAfterMs: RESTART_LIMIT_MS,
    check: () => imagesAfterRestart(restart),
    onDone: (list) => showRestartResult(queryClient, restart, list),
    onTooLate: () => {},
  })

  async function stay() {
    setBusy(true)
    setError(undefined)
    try {
      const { images } = await getSystemImages()
      if (!images.some(({ name, isDefaultBoot }) => name === from && isDefaultBoot)) await setDefaultSystemImage(from)
      await queryClient.invalidateQueries({ queryKey: ['system-images'], exact: true })
      useVyosUpdateStore.setState({ restart: null })
    } catch (err) {
      setError(requestErrorText(err))
      setBusy(false)
    }
  }

  return (
    <Stack gap="md">
      <Alert color="red">The router didn't restart{restart.error ? `: ${restart.error}` : '.'}</Alert>
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="flex-end" gap="xs">
        <BusyButton variant="default" loading={busy} onClick={() => void stay()}>
          Stay on {from}
        </BusyButton>
        {/* Back to the button that asked for it, which looks at everything again. */}
        <Button
          onClick={() =>
            useVyosUpdateStore.setState({ restart: undoes ? { ...undoes, done: true, switched: true } : null })
          }
        >
          Try again
        </Button>
      </Group>
    </Stack>
  )
}
