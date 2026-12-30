import { Check, Copy, Share } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Problem } from '@/design/form'
import { Button, Sheet } from '@/design/primitives'
import { explain, supabase } from '@/lib/backend'

/** A link for one person. Made when it is asked for, since each works only once. */
export function InviteSomebody({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (open) return
    setLink('')
    setCopied(false)
    setProblem('')
  }, [open])

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      // Some browsers refuse it here. The link is on screen as well.
    }
  }
  const make = async () => {
    setBusy(true)
    setProblem('')
    try {
      const { data, error } = await (await supabase()).rpc('invite_somebody')
      if (error) throw error
      const url = `${window.location.origin}/join#${data}`
      setLink(url)
      await copy(url)
    } catch (error) {
      setProblem(explain(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Invite somebody">
      <p className="m-0 mb-5 text-[15px] leading-relaxed text-ink-2">
        Soundcheck grows one musician at a time. The link lets in one person and works for 14 days. To bring somebody into your band, invite them on the band&rsquo;s page instead: then their place is waiting for them.
      </p>
      <Problem>{problem}</Problem>
      {link ? (
        <div className="sc-arrive flex flex-col gap-3">
          <div className="sc-num truncate rounded-md bg-sunk px-4 py-3 text-[13px] text-ink-2 select-all">{link}</div>
          <div className="flex gap-2">
            <Button size="lg" variant="solid" className="flex-1" onClick={() => void copy(link)}>
              {copied ? <Check size={16} strokeWidth={2.5} /> : <Copy size={16} strokeWidth={2.25} />} {copied ? 'Copied' : 'Copy'}
            </Button>
            {typeof navigator.share === 'function' && (
              <Button size="lg" className="flex-1" onClick={() => void navigator.share({ title: 'Join me on Soundcheck', url: link }).catch(() => {})}>
                <Share size={16} strokeWidth={2.25} /> Share
              </Button>
            )}
          </div>
        </div>
      ) : (
        <Button size="lg" variant="solid" className="w-full" disabled={busy} onClick={() => void make()}>
          Make a link
        </Button>
      )}
    </Sheet>
  )
}
