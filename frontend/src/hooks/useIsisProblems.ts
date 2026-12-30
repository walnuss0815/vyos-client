import { asString, child, childEntries } from '../lib/configTree'
import { keptEntries } from '../lib/formFields'
import { interfaceNode } from '../lib/interfaceParse'
import { ISIS_LEVEL_NAMES, ISIS_LEVELS, type IsisInterface } from '../lib/isisForm'
import type { IsisSettings } from '../lib/isisSettingsForm'
import type { Queued } from '../lib/queuedRows'
import { useInterfaces } from './useInterfaces'
import { useQueuedConfig } from './useQueuedConfig'

/** Why VyOS would reject the settings of IS-IS, if no single form can know it,
 * and the levels that the router has after the commit. */
export function useIsisProblems(base: string[], settings: IsisSettings, interfaces: Queued<IsisInterface>[]) {
  const { redistribute } = useQueuedConfig(base.join(' ')).node(
    (protocols) => ({ redistribute: child(child(protocols, 'isis'), 'redistribute') }),
    [...base, 'isis', 'redistribute'],
  )
  const { tree } = useQueuedConfig('interfaces').node((tree) => ({ tree }), ['interfaces'])
  const live = useInterfaces().data
  const mtuOf = (name: string) =>
    Number(asString(child(interfaceNode(name, tree), 'mtu')) ?? live?.find((iface) => iface.name === name)?.mtu)

  const kept = keptEntries(interfaces)
  const levels = ISIS_LEVELS.filter((level) => !['level-1', 'level-2'].includes(settings.level) || settings.level === level)
  const largest = Number(settings.lspMtu || 1497)
  const tooSmall = kept.filter(({ name }) => mtuOf(name) < largest + 3)
  const smallest = Math.min(...tooSmall.map(({ name }) => mtuOf(name)))
  const tooHigh = settings.metricStyle === 'narrow' ? kept.filter(({ metric }) => Number(metric) > 63) : []
  const wrongLevels = ['ipv4', 'ipv6'].flatMap((family) =>
    childEntries(redistribute, family)
      .filter(([, source]) => ISIS_LEVELS.some((level) => child(source, level) !== undefined && !levels.includes(level)))
      .map(([source]) => source),
  )

  const problems = [
    !settings.net && 'Enter the NET in the settings.',
    kept.length === 0 && 'IS-IS needs at least one interface.',
    tooSmall.length > 0 &&
      `${tooSmall.map(({ name }) => `${name} has an MTU of ${mtuOf(name)}`).join(', ')}. Set the largest announcement to ${smallest - 3} bytes in the settings, under More options.`,
    tooHigh.length > 0 &&
      `The metric style narrow only allows metrics up to 63: change that of ${tooHigh.map(({ name }) => name).join(', ')}.`,
    wrongLevels.length > 0 &&
      `This router only has ${ISIS_LEVEL_NAMES[levels[0]].toLowerCase()}, but ${[...new Set(wrongLevels)].join(', ')} is redistributed into the other one.`,
  ].filter((problem) => problem !== false)
  return { problems, levels }
}
