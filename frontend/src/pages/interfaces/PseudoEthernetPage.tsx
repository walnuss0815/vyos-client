import { Alert, SimpleGrid } from '@mantine/core'
import { AreaHelp } from '../../components/AreaLayout'
import CheckField from '../../components/CheckField'
import InterfaceField from '../../components/InterfaceField'
import CommonOptions from '../../components/interfaces/CommonOptions'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import { typeFields } from '../../components/interfaces/typeFields'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import { useOtherInterfaces } from '../../hooks/useOtherInterfaces'
import { child } from '../../lib/configTree'
import { interfaceNode } from '../../lib/interfaceParse'
import { sourceUserError } from '../../lib/overlayForm'
import { sourceError } from '../../lib/pppoeForm'
import { anycastError, modeError, pseudoEthernetFormat, type PseudoEthernetValues } from '../../lib/pseudoEthernetForm'

type Props = TypeFieldsProps<PseudoEthernetValues>

const PSEUDO_ETHERNET: InterfaceType<PseudoEthernetValues> = {
  node: 'pseudo-ethernet',
  kind: 'pseudo-Ethernet interface',
  prefix: 'peth',
  format: pseudoEthernetFormat,
  describe: ({ sourceInterface, mode, anycastGateway }) => [
    sourceInterface && `on ${sourceInterface}`,
    mode && `mode ${mode}`,
    anycastGateway && 'anycast gateway',
  ],
  Fields: PseudoEthernetFields,
  Options: PseudoEthernetOptions,
  mtuHint: () =>
    "The size of the largest packet in bytes. It can't be more than that of the interface below.",
  // VyOS only applies a number, so the old one stays until the router restarts.
  mtuWarning: ({ mtu }, iface) =>
    iface?.mtu && !mtu.trim() ? 'After you remove the number, the size stays until the router restarts.' : undefined,
}

export default function PseudoEthernetPage() {
  return (
    <>
      <AreaHelp text="Gives a network card a second MAC address (MACVLAN), as if the router had another card in the same network. Use it for a second address from the provider, for example." />
      <InterfaceCards type={PSEUDO_ETHERNET} />
    </>
  )
}

const MODES = {
  private: 'Kept apart (private)',
  bridge: 'Connected (bridge)',
  vepa: 'Through the switch (vepa)',
  passthru: 'The only one on the card (passthru)',
}

function PseudoEthernetFields(props: Props) {
  const { name, values } = props
  const { sourceInterface } = values
  const { others, tree, committed } = useOtherInterfaces('pseudo-ethernet', pseudoEthernetFormat, name)
  const before = child(interfaceNode(name, committed), 'source-interface')
  const field = typeFields(
    props,
    {
      sourceInterface: sourceError(sourceInterface, tree) ?? sourceUserError(sourceInterface, name, tree, ['macsec']),
      mode: modeError(values, others),
    },
    { sourceInterface: sourceInterface.trim() ? undefined : 'Enter an interface.' },
  )

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <InterfaceField
          label="Interface"
          required
          placeholder="eth1"
          {...field('sourceInterface')}
          hint="The network card, or a VLAN, bond or bridge."
        />
        <SelectField
          label="Others on the same card"
          options={Object.keys(MODES)}
          labels={MODES}
          empty="Default (kept apart)"
          {...field('mode')}
          hint="Whether pseudo-Ethernet interfaces on one card reach each other. With vepa, only if the switch sends their packets back."
        />
      </SimpleGrid>
      {before !== undefined && before !== sourceInterface.trim() && (
        <Alert color="yellow" py="xs">
          VyOS accepts another interface, but only uses it after the router was restarted. To change it now, delete {name},
          commit, and add it again.
        </Alert>
      )}
    </>
  )
}

function PseudoEthernetOptions(props: Props) {
  const field = typeFields(props, { anycastGateway: anycastError(props.values) })
  return (
    <>
      <CommonOptions {...props} />
      <OptionalFieldset legend="EVPN" empty={!props.values.anycastGateway}>
        <CheckField
          label="Shared gateway of several routers (anycast)"
          {...field('anycastGateway')}
          hint="All routers of an EVPN network have the same address and MAC address here, so that each device uses the nearest one."
        />
      </OptionalFieldset>
    </>
  )
}
