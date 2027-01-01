import { createStore, useStore } from '@/lib/store'

/** Something that just happened, at the bottom of the page for a few seconds. There is only ever one. */
export interface Notice {
  text: string
  undo?: () => void
}
const notices = createStore<Notice | null>(null)

export const useNotice = (): Notice | null => useStore(notices)
export const say = (notice: Notice): void => notices.set(notice)
export const hush = (): void => notices.set(null)
/** Whether this is still what is being said. */
export const isSaid = (notice: Notice | null): boolean => notice !== null && notices.get() === notice
