import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import {
  barsFromString,
  barsToString,
  chartFromSong,
  songPartsFromChart,
  UNDRAWABLE,
} from '@/features/music/chart-doc'
import { ChartDocSchema } from '@/features/music/chart-schema'

describe('chart document', () => {
  it('carries every song in the repertoire there and back unchanged', () => {
    for (const song of Object.values(loadContent().songs)) {
      const parts = songPartsFromChart(ChartDocSchema.parse(chartFromSong(song)), song.meter)
      expect(parts.structure, song.id).toEqual(song.structure)
      expect(parts.cues, song.id).toEqual(song.cues)
    }
  })

  it('places chords at exact fractions of the bar', () => {
    const at = (chords: string, meter: string) =>
      barsFromString(chords, meter)[0]!.chords.map((c) => c.at)
    expect(at('| C F |', '4/4')).toEqual([[0, 1], [1, 2]])
    expect(at('| C F G |', '4/4')).toEqual([[0, 1], [1, 3], [2, 3]])
    expect(at('| C F |', '7/8')).toEqual([[0, 1], [7, 16]])
  })

  it('keeps blank bars', () => {
    const structure = [{ id: 'solo', label: 'Solo', bars: 8, repeat: 1 }]
    const chart = chartFromSong({ structure, cues: [], meter: '4/4' })
    expect(songPartsFromChart(chart, '4/4').structure).toEqual(structure)
  })

  it('accepts meter and key changes, endings and D.S. al Coda', () => {
    const chart = {
      schema: 1,
      cues: [],
      sections: [
        {
          id: 'a',
          label: 'A',
          repeat: 1,
          bars: [
            { marker: 'segno', repeatStart: true, chords: [{ at: [0, 1], symbol: 'Am' }] },
            { meter: '7/8', chords: [{ at: [0, 1], symbol: 'F' }, { at: [5, 8], symbol: 'G' }] },
            { meter: '4/4', endings: [1], repeatEnd: 2, chords: [{ at: [0, 1], symbol: 'E7' }] },
            { endings: [2], key: 'Bm', chords: [], jump: { to: 'segno', until: 'coda' } },
          ],
        },
      ],
    }
    expect(ChartDocSchema.safeParse(chart).success).toBe(true)
  })

  it('refuses to flatten what a bar string cannot say', () => {
    expect(barsToString([{ meter: '7/8', chords: [{ at: [0, 1], symbol: 'C' }] }], '4/4')).toBeNull()
    expect(barsToString([{ chords: [{ at: [1, 4], symbol: 'C' }] }], '4/4')).toBeNull()

    const odd = { id: 'a', label: 'A', repeat: 2, bars: [{ meter: '7/8', chords: [] }] }
    const { structure } = songPartsFromChart({ schema: 1, sections: [odd], cues: [] }, '4/4')
    expect(structure).toEqual([{ id: 'a', label: 'A', repeat: 2, cue: UNDRAWABLE, bars: 1 }])
  })
})
