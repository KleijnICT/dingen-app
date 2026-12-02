import { earliest, PurgeTimer } from '../auth/purge.js'

/**
 * Counts requests per key in a sliding window, in memory only. Keys whose
 * last request is older than the window are forgotten by themselves.
 */
export class WindowLimit {
  private readonly hits = new Map<string, number[]>()
  private readonly timer: PurgeTimer

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.timer = new PurgeTimer(
      () => earliest([...this.hits.values()].map((h) => (h.at(-1) ?? 0) + this.windowMs)),
      (at) => this.forget(at),
    )
  }

  /** Counts a request under `key`; false (not counted) when it is over the limit. */
  allow(key: string): boolean {
    const now = this.now()
    const recent = (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs)
    if (recent.length >= this.limit) {
      this.hits.set(key, recent)
      return false
    }
    recent.push(now)
    this.hits.set(key, recent)
    this.timer.schedule()
    return true
  }

  stop(): void {
    this.timer.stop()
  }

  private forget(at: number): void {
    for (const [key, h] of this.hits)
      if ((h.at(-1) ?? 0) + this.windowMs <= at) this.hits.delete(key)
  }
}

/** The OAuth limits (spec/mcp-oauth-draft.md §2.8). */
export function oauthLimits(now?: () => number) {
  return {
    register: new WindowLimit(10, 60 * 60 * 1000, now),
    authorize: new WindowLimit(30, 10 * 60 * 1000, now),
    token: new WindowLimit(60, 10 * 60 * 1000, now),
    /** For the whole server: fetching client documents. */
    documents: new WindowLimit(20, 60 * 60 * 1000, now),
  }
}
