import type { ScoreSection } from '@/features/music/score'
import type { Run } from '@/design/dust/Gleam'
import type { Marked } from './types'

/**
 * Where a section as a whole is marked, and not each thing in it. A chorus that
 * went up a half step is one change to whoever reads it, and not eight.
 */
export function wholeOf(section: ScoreSection, marked: Marked): { bars: boolean; lines: boolean } {
  const { bars, lines } = section
  return {
    bars: !!marked && bars.length > 1 && bars.every((bar) => marked.bars.has(bar.index)),
    lines: !!marked && lines.length > 1 && lines.every((line) => marked.lines.has(line.index)),
  }
}

/** Which bars next to each other are changed in the row that begins with bar `first`, by column. What is picked has a colour of its own. */
export function runsOf(changed: ReadonlySet<number>, first: number, columns: number, picked: { from: number; to: number } | null): Run[] {
  const runs: Array<[number, number]> = []
  for (let column = 0; column < columns; column++) {
    const bar = first + column
    if (!changed.has(bar) || (picked && bar >= picked.from && bar <= picked.to)) continue
    const last = runs.at(-1)
    if (last?.[1] === column - 1) last[1] = column
    else runs.push([column, column])
  }
  return runs
}
