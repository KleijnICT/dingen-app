import { withBase } from '../base.js'

/**
 * The app icon (apps/web/public/icon.svg) next to the name "Dingen": in the sidebar's head and
 * on the sign-in screens. Decorative, so it has no text of its own: the name beside it says it.
 */
export function AppMark({ size }: { size: number }) {
  return (
    <img
      className="app-mark"
      src={withBase('/icon.svg')}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  )
}
