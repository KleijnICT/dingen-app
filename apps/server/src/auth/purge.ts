/**
 * Forgetting what the limiters remember. The limits of signing in, two-step
 * codes, password resets and invitation requests count in memory, under a
 * client address, an email address or an account. Each entry has a moment
 * after which it means nothing any more; this timer makes sure it is then
 * dropped by itself, also when the same key never comes back.
 */

/** How long after an entry has run out the server may still hold it. */
export const PURGE_SLACK_MS = 60 * 1000

/** The longest delay `setTimeout` takes. */
const MAX_DELAY_MS = 2 ** 31 - 1

/**
 * One timer at a time. `schedule` sets it for the moment the entry that runs
 * out first is `PURGE_SLACK_MS` past its end; it then purges and is set again
 * while anything is left. The timer is `unref`: it never keeps the process
 * running.
 */
export class PurgeTimer {
  private timer: ReturnType<typeof setTimeout> | null = null

  /**
   * @param nextEnd the moment (ms) the first entry held runs out, or null when nothing is held
   * @param purge drops every entry that has run out at `now` (ms)
   */
  constructor(
    private readonly nextEnd: () => number | null,
    private readonly purge: (now: number) => void,
  ) {}

  /** Call after anything was remembered. */
  schedule(): void {
    if (this.timer) return
    const end = this.nextEnd()
    if (end === null) return
    const delay = Math.min(MAX_DELAY_MS, Math.max(0, end + PURGE_SLACK_MS - Date.now()))
    this.timer = setTimeout(() => {
      this.timer = null
      this.purge(Date.now())
      this.schedule()
    }, delay)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}

/** The smallest of `values`, or null when there are none. */
export function earliest(values: Iterable<number>): number | null {
  let min: number | null = null
  for (const value of values) if (min === null || value < min) min = value
  return min
}
