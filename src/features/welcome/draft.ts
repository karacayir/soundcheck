import type { Place } from '@/features/people/places'
import type { Visibility } from '@/features/people/types'
import { createStore, safeStorage } from '@/lib/store'

/** The answers so far. Kept on the device: a call in the middle of it costs nothing. */
export interface Draft {
  first: string
  last: string
  /** In order: the first is the main one. */
  instruments: string[]
  /** Already stored, under this name. */
  photo: string | null
  /** Null: the first of what is offered. */
  address: string | null
  place: Place | null
  genres: string[]
  /** As it was typed. */
  birthday: string
  reasons: string[]
  visibility: Visibility
}

const KEY = 'soundcheck:welcome:v1'
export const EMPTY: Draft = { first: '', last: '', instruments: [], photo: null, address: null, place: null, genres: [], birthday: '', reasons: [], visibility: 'public' }

function kept(): Draft {
  try {
    return { ...EMPTY, ...(JSON.parse(safeStorage.read(KEY) ?? '{}') as Partial<Draft>) }
  } catch {
    return EMPTY
  }
}

export const draftStore = createStore<Draft>(kept(), (draft) => safeStorage.write(KEY, JSON.stringify(draft)))
export const setDraft = (patch: Partial<Draft>): void => draftStore.set((draft) => ({ ...draft, ...patch }))
export function forgetDraft(): void {
  draftStore.set(EMPTY)
  safeStorage.remove(KEY)
}

export const STEPS = ['name', 'instruments', 'main', 'photo', 'username', 'place', 'genres', 'birthday', 'reason', 'card'] as const
export type Step = (typeof STEPS)[number]

/** Whoever plays one thing is not asked which one it is. */
export const stepsFor = (draft: Draft): Step[] => STEPS.filter((step) => step !== 'main' || draft.instruments.length > 1)

/** Where somebody may be: not past a question that has to have an answer. */
export function stepAt(asked: string | null, draft: Draft): Step {
  if (!draft.first.trim()) return 'name'
  const step = stepsFor(draft).find((s) => s === asked) ?? 'name'
  return !draft.instruments.length && step !== 'name' ? 'instruments' : step
}
