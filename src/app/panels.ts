import { createStore } from '@/lib/store'

/** Panels that can be opened from anywhere (see `Panels.tsx`). */
export type Panel = 'invite' | 'band'

export const panelStore = createStore<Panel | null>(null)
export const openPanel = (panel: Panel): void => panelStore.set(panel)
export const closePanel = (): void => panelStore.set(null)
