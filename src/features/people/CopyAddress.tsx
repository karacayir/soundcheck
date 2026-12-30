import { Check, Copy } from 'lucide-react'
import { useSharing } from '@/lib/share'

/** Where this page is, to pass on. */
export function CopyAddress({ address }: { address: string }) {
  const { done, copy } = useSharing()
  const copied = done === 'copied'
  const Icon = copied ? Check : Copy
  return (
    <button
      type="button"
      aria-label={`Copy the link to /${address}`}
      onClick={() => void copy(`/${address}`)}
      className="group -mx-2 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full px-2 text-[14.5px] text-ink-3 transition-colors duration-150 hover:bg-sunk hover:text-ink"
    >
      <span className="truncate">/{address}</span>
      <Icon aria-hidden size={13} strokeWidth={2.25} className={copied ? 'shrink-0 text-accent' : 'shrink-0'} />
      <span role="status" className="sr-only">
        {copied && 'Copied'}
      </span>
    </button>
  )
}
