import { cx } from './primitives'

/**
 * Where something will be. Only shows when it takes long enough to wonder, so
 * that a quick answer never flickers.
 */
export function Ghost({ className }: { className?: string }) {
  return <span aria-hidden className={cx('sc-ghost-of block bg-card', className)} />
}

export function GhostPage() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Ghost className="mt-16 h-16 w-3/5 rounded-lg" />
      <Ghost className="mt-5 h-5 w-2/5 rounded-full" />
      <Ghost className="mt-12 h-20 w-full rounded-lg" />
      <Ghost className="mt-3 h-20 w-full rounded-lg" />
    </div>
  )
}
