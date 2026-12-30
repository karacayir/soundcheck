import { ImagePlus } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Problem } from '@/design/form'
import { Button, cx, Sheet } from '@/design/primitives'
import { explain } from '@/lib/backend'
import { kept, NoPicture, openPicture, paint, pieceOf, uploadPhoto, WHOLE, type Cut, type Shape } from './photo'

const CLOSEST = 4

/** The picture in its frame: moved with a finger, closer with two, with the wheel or the slider. */
export function Cropper({ picture, shape, cut, onCut, className }: { picture: ImageBitmap; shape: Shape; cut: Cut; onCut: (cut: Cut) => void; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef({ cut, onCut })
  latest.current = { cut, onCut }
  const fingers = useRef(new Map<number, { x: number; y: number }>())

  const draw = useCallback(() => {
    const target = canvas.current!
    const ratio = Math.min(3, devicePixelRatio || 1)
    target.width = Math.round(target.clientWidth * ratio)
    target.height = Math.round(target.clientHeight * ratio)
    if (target.width && target.height) paint(target.getContext('2d')!, picture, shape, latest.current.cut)
  }, [picture, shape])
  useLayoutEffect(draw, [draw, cut])
  // In a sheet it is there before the sheet opens, and has no size until then.
  useEffect(() => {
    const sized = new ResizeObserver(draw)
    sized.observe(canvas.current!)
    return () => sized.disconnect()
  }, [draw])

  const change = useCallback((next: Cut) => latest.current.onCut(kept(picture, shape, { ...next, zoom: Math.min(CLOSEST, next.zoom) })), [picture, shape])

  // Not passive, or the page scrolls along.
  useEffect(() => {
    const target = canvas.current!
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const { cut } = latest.current
      change({ ...cut, zoom: cut.zoom * Math.exp(-event.deltaY / 400) })
    }
    target.addEventListener('wheel', onWheel, { passive: false })
    return () => target.removeEventListener('wheel', onWheel)
  }, [change])

  const onMove = (event: PointerEvent) => {
    const down = fingers.current
    const before = down.get(event.pointerId)
    if (!before) return
    const now = { x: event.clientX, y: event.clientY }
    const other = [...down].find(([id]) => id !== event.pointerId)?.[1]
    down.set(event.pointerId, now)
    const { cut } = latest.current
    const piece = pieceOf(picture, shape, cut)
    const size = canvas.current!.clientWidth
    const share = other ? 0.5 : 1
    const zoom = other ? (cut.zoom * Math.hypot(now.x - other.x, now.y - other.y)) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y)) : cut.zoom
    change({
      x: cut.x - (((now.x - before.x) * share) / size) * (piece.width / picture.width),
      y: cut.y - (((now.y - before.y) * share) / size) * (piece.width / picture.height),
      zoom,
    })
  }
  const onKey = (event: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[event.key]
    if (!step) return
    event.preventDefault()
    change({ ...cut, x: cut.x + step[0]!, y: cut.y + step[1]! })
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label="Your photo. Arrow keys move it."
        onKeyDown={onKey}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
        }}
        onPointerMove={onMove}
        onPointerUp={(event) => fingers.current.delete(event.pointerId)}
        onPointerCancel={(event) => fingers.current.delete(event.pointerId)}
        className={cx('cursor-grab touch-none bg-sunk select-none active:cursor-grabbing', className)}
      />
      <input
        type="range"
        aria-label="Zoom"
        min={1}
        max={CLOSEST}
        step={0.01}
        value={cut.zoom}
        onChange={(e) => change({ ...cut, zoom: Number(e.target.value) })}
        className="w-44"
      />
    </div>
  )
}

/** Choosing a file: the button, or dropping one on whatever is inside. */
export function FileDrop({ onFile, label, className, children }: { onFile: (file: File) => void; label: string; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false)
  return (
    <label
      className={cx('relative block cursor-pointer rounded-full transition-transform duration-150 has-focus-visible:outline-2 has-focus-visible:outline-accent active:scale-[0.98]', over && 'scale-[1.03]', className)}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const file = event.dataTransfer.files[0]
        if (file) onFile(file)
      }}
    >
      <input
        type="file"
        accept="image/*"
        aria-label={label}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // The same file can be chosen again.
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
      {children}
    </label>
  )
}

export interface Picture {
  picture: ImageBitmap | null
  cut: Cut
  problem: string
  open: (file: Blob) => Promise<void>
  move: (cut: Cut) => void
  clear: () => void
}
export function usePicture(): Picture {
  const [picture, setPicture] = useState<ImageBitmap | null>(null)
  const [cut, setCut] = useState(WHOLE)
  const [problem, setProblem] = useState('')
  const open = useCallback(async (file: Blob) => {
    setProblem('')
    try {
      const opened = await openPicture(file)
      setCut(WHOLE)
      setPicture(opened)
    } catch (error) {
      setProblem(error instanceof NoPicture ? error.message : explain(error))
    }
  }, [])
  return { picture, cut, problem, open, move: setCut, clear: useCallback(() => setPicture(null), []) }
}

/** A photo that is there already, or could be: tap it to choose another. */
export function PhotoField({
  shape,
  label,
  has,
  onChange,
  frame,
  children,
}: {
  shape: Shape
  label: string
  /** Whether there is one to remove. */
  has: boolean
  onChange: (path: string | null) => Promise<void> | void
  /** Of the picture while it is moved: its shape and size. */
  frame: string
  children: ReactNode
}) {
  const { picture, cut, problem, open, move, clear } = usePicture()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')

  const use = async (what: () => Promise<string | null>) => {
    setBusy(true)
    setFailed('')
    try {
      await onChange(await what())
      clear()
    } catch (error) {
      setFailed(explain(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-4">
      <FileDrop onFile={(file) => void open(file)} label={label} className="group shrink-0">
        {children}
        <span className="absolute right-0 bottom-0 flex size-8 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_0_0_3px_var(--sc-bg)] transition-transform duration-150 group-hover:scale-105">
          <ImagePlus size={15} strokeWidth={2.25} />
        </span>
      </FileDrop>
      <div className="flex min-w-0 flex-col items-start gap-1">
        {has && (
          <Button size="sm" variant="quiet" disabled={busy} onClick={() => void use(async () => null)}>
            Remove photo
          </Button>
        )}
        <Problem>{problem || (!picture && failed)}</Problem>
      </div>
      <Sheet open={picture !== null} onClose={clear} title="Move and zoom">
        <div className="flex flex-col items-center gap-5">
          {picture && <Cropper picture={picture} shape={shape} cut={cut} onCut={move} className={frame} />}
          <Problem>{failed}</Problem>
          <Button variant="solid" size="lg" className="w-full" disabled={busy} onClick={() => void use(() => uploadPhoto(picture!, shape, cut))}>
            {busy ? 'Saving…' : 'Use this photo'}
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
