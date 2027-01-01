import { Globe, Lock } from 'lucide-react'
import { ChoiceRow } from './pickers'
import type { Visibility } from './types'

export function VisibilityPicker({ value, onChange, words, label = 'Who can see it' }: { value: Visibility; onChange: (value: Visibility) => void; /** What each of them means here. */ words: Record<Visibility, string>; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-2">
      <ChoiceRow role="radio" on={value === 'public'} title="Public" icon={<Globe size={19} strokeWidth={2} />} onClick={() => onChange('public')}>
        {words.public}
      </ChoiceRow>
      <ChoiceRow role="radio" on={value === 'private'} title="Private" icon={<Lock size={19} strokeWidth={2} />} onClick={() => onChange('private')}>
        {words.private}
      </ChoiceRow>
    </div>
  )
}
