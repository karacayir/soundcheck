import { useState } from 'react'

/**
 * What somebody types in a field that does not take everything. When what is
 * kept becomes another one, by Undo for example, the field has it at once, and
 * not a moment after everything around it.
 */
export function useTyped(kept: string): [typed: string, setTyped: (typed: string) => void] {
  const [typed, setTyped] = useState(kept)
  const [was, setWas] = useState(kept)
  if (was !== kept) {
    setWas(kept)
    setTyped(kept)
  }
  return [typed, setTyped]
}
