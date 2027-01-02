import { Seam } from '@/design/dust/Embers'

/** Where a section was, and the page has closed again. A tap shows it, and another one puts it away. */
export function Scar({ id, label, back, onPeek }: { id: string; label: string; /** It is shown again right now. */ back: boolean; onPeek: () => void }) {
  return (
    <button type="button" data-gone={id} aria-pressed={back} title={back ? 'Put it away again' : 'Show it as it was'} onClick={onPeek} className="sc-arrive flex h-9 w-full items-center gap-3 rounded-full px-1 text-[13px]">
      <Seam className="flex-1 [mask-image:linear-gradient(to_right,transparent,#000)]" />
      <span className="sc-tight min-w-0 truncate">
        <b className="font-medium text-accent">{label || 'A section'}</b> <span className="text-ink-2">{back ? 'as it was' : 'taken out'}</span>
      </span>
      <Seam className="flex-1 [mask-image:linear-gradient(to_left,transparent,#000)]" />
    </button>
  )
}
