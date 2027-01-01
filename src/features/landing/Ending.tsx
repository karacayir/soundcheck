import { ArrowUp } from 'lucide-react'
import { Credits } from '@/features/audio/SoundSheet'
import { Arrive } from './Arrive'
import { Enter } from './Hero'

export function Ending() {
  return (
    <div className="mx-auto flex min-h-[92svh] max-w-[1080px] flex-col px-5 pt-[16vh]">
      <Arrive>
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
        <p className="m-0 mt-6 text-[14.5px] leading-snug text-ink-3">Soundcheck is invite only. Everybody who is in can let somebody in.</p>
      </Arrive>
      <footer className="mt-auto pt-24 pb-28 text-[13.5px] leading-relaxed text-pretty text-ink-3 sm:pb-12">
        <p className="m-0 max-w-[72ch]">
          Nothing on this page is a video. The charts, the words and the band are the app itself, playing a song that does not exist for a band that does not either.
        </p>
        <div className="mt-3 max-w-[72ch]">
          <Credits />
        </div>
      </footer>
    </div>
  )
}
