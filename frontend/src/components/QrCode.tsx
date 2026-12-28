import { encode } from 'uqr'

/** `text` as a QR code. It is drawn in the browser, so `text` can be a secret.
 * Always dark on light, because some cameras can't read the reverse. */
export default function QrCode({ text, label }: { text: string; label: string }) {
  // Low error correction: a screen isn't dirty, and big squares are easier to read.
  const { data, size } = encode(text, { ecc: 'L', border: 4 })
  const dark = data.flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : [])))
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="w-full max-w-72">
      <rect width={size} height={size} fill="#fff" />
      <path d={dark.join('')} fill="#000" />
    </svg>
  )
}
