import { ArrowUp } from 'lucide-react'
import { readable } from '@/design/dust/Atmosphere'
import { Patch } from '@/design/dust/Patch'
import { Credits } from '@/features/audio/SoundSheet'
import { Arrive } from './Arrive'
import { Enter } from './Hero'

export function Ending() {
  return (
    <div className="relative mx-auto flex min-h-[92svh] max-w-[1080px] flex-col px-5 pt-(--sc-apart)">
      <Patch heat={0.66} spread={1} density={0.34} blob={[0.55, 0.5, 0.8, 0.46]} className="bottom-[90px] h-[300px]" />
      <Arrive>
        <div ref={readable} className="w-fit">
          <h2 className="sc-display m-0 max-w-[13ch] text-[clamp(50px,10.4vw,124px)]">
            <span className="block">Got an invite?</span> Bring your instrument.
          </h2>
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4 sm:mt-11">
            <Enter />
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="sc-tight flex h-11 items-center gap-2 text-[16.5px] font-medium text-ink-2 transition-colors duration-150 hover:text-ink"
            >
              <ArrowUp size={17} strokeWidth={2.25} /> One more time, from the top
            </button>
          </div>
          <p className="m-0 mt-6 max-w-[44ch] text-[15px] leading-snug text-pretty text-ink-2 sm:max-w-none">Invite only. You sign in with a code from your email, so there is no password.</p>
        </div>
      </Arrive>
      <footer className="mt-auto pt-36 pb-28 text-[13.5px] leading-relaxed text-pretty text-ink-3 sm:pt-24 sm:pb-12">
        <div ref={readable} className="w-fit">
          <p className="m-0">The people, the bands and the song on this page are made up.</p>
          <div className="mt-2 max-w-[72ch]">
            <Credits />
          </div>
        </div>
      </footer>
    </div>
  )
}
