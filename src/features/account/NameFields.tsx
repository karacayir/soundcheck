import { Field, Input } from '@/design/form'

export interface PersonName {
  first: string
  /** Empty for somebody without one. */
  last: string
}

/** Last name is optional: not everybody has one. */
export function NameFields({
  value,
  onChange,
  autoFocus,
}: {
  value: PersonName
  onChange: (name: PersonName) => void
  autoFocus?: boolean
}) {
  return (
    <div className="grid w-full grid-cols-2 gap-3">
      <Field label="First name">
        <Input
          required
          autoFocus={autoFocus}
          maxLength={100}
          autoComplete="given-name"
          value={value.first}
          onChange={(e) => onChange({ ...value, first: e.target.value })}
        />
      </Field>
      <Field label="Last name">
        <Input
          maxLength={100}
          autoComplete="family-name"
          value={value.last}
          onChange={(e) => onChange({ ...value, last: e.target.value })}
        />
      </Field>
    </div>
  )
}
