import { Tooltip } from '@mantine/core'
import { useClickOutside } from '@mantine/hooks'
import IconInfoCircle from '@tabler/icons-react/icons/IconInfoCircle'
import { useState } from 'react'

/**
 * A small "i" icon with a short explanation, shown on hover, keyboard
 * focus and tap. FieldLabel puts one next to a field's label.
 *
 * Write the text in your own words: VyOS's own help texts are GPLv2,
 * this app is Apache-2.0.
 *
 * The icon sits inside `<label>`s, so it must not be a `<button>`: that
 * is labelable and would take the label away from the field. For the
 * same reason a click must not reach the label, where it would toggle
 * the checkbox.
 *
 * The text is the icon's accessible name. Inside a checkbox's label it
 * becomes part of the checkbox's name, and `getByLabelText` finds it, so
 * don't repeat the label of a nearby field in it.
 */
export default function InfoTooltip({ text }: { text: string }) {
  // Mantine's own touch support closes it again right after the tap.
  const [tapped, setTapped] = useState(false)
  const ref = useClickOutside<HTMLSpanElement>(() => setTapped(false), null, undefined, tapped)

  return (
    <Tooltip label={text} opened={tapped || undefined}>
      <span
        ref={ref}
        role="button"
        tabIndex={0}
        aria-label={text}
        onClick={(e) => e.preventDefault()}
        onPointerUp={(e) => e.pointerType === 'touch' && setTapped((open) => !open)}
        className="mantine-focus-auto relative inline-flex cursor-help rounded-full text-slate-500 after:absolute after:-inset-1 hover:text-slate-300"
      >
        <IconInfoCircle aria-hidden size={14} />
      </span>
    </Tooltip>
  )
}
