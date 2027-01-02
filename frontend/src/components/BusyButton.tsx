import { Button, type ButtonProps } from '@mantine/core'
import type { ComponentProps } from 'react'

/** The `<button>` of Mantine's Button or ActionIcon, as its `component`. They
 * disable it while `loading`, and the focus would be lost. */
export function FocusableButton({ disabled, onClick, type = 'button', ...props }: ComponentProps<'button'>) {
  const busy = !!(props as { 'data-loading'?: boolean })['data-loading']
  return (
    <button
      {...props}
      type={type}
      disabled={disabled && !busy}
      aria-disabled={busy || props['aria-disabled']}
      onClick={busy ? (e) => e.preventDefault() : onClick}
    />
  )
}

/** A button that keeps the focus while it is `loading`, and ignores clicks. */
export default function BusyButton(props: ButtonProps & Omit<ComponentProps<'button'>, keyof ButtonProps>) {
  return <Button component={FocusableButton} {...props} />
}
