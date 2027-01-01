import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changesOf } from '../src/features/song/changes'
import { Hand, Loop } from '../src/features/landing/playheads'
import { REQUESTS, WRITTEN } from '../src/features/landing/requests'
import { arriving, ease, passing, pinned } from '../src/features/landing/scroll'
import { BEATS, NIGHT, nextSaturday, PLAYERS, playerOf, SCORE, SONG } from '../src/features/landing/story'
import { instrumentOf } from '../src/features/people/instruments'

describe('the song of the landing page', () => {
  it('is as long as it says', () => {
    expect(BEATS).toBe(224)
    expect((BEATS / SONG.tempo!) * 60).toBe(120)
    expect(SONG.duration).toBe('2:00')
  })

  it('has a chord in every bar, and a moment for every line', () => {
    for (const section of SCORE.sections) {
      expect(section.bars.length, section.label).toBe(section.beats / SCORE.perBar)
      for (const bar of section.bars) expect(bar.chords.length, `${section.label}`).toBeGreaterThan(0)
      let before = -1
      for (const line of section.lines) {
        expect(line.from, line.text).toBeGreaterThan(before)
        expect(line.from, line.text).toBeLessThan(section.from + section.beats)
        before = line.from
      }
    }
  })

  it('is played by a band that has the instruments the app knows', () => {
    for (const player of PLAYERS) expect(instrumentOf(player.plays).id).toBe(player.plays)
    expect(playerOf('bass').name).toBe('Ruth')
  })

  it('is in the running order, with what the chart says about it', () => {
    expect(NIGHT).toContainEqual({ kind: 'song', song: SONG.title, key: SONG.key, tempo: SONG.tempo, seconds: 120 })
  })
})

describe('the next show', () => {
  it.each([
    ['a Friday', '2027-01-01T12:00', '2027-01-02'],
    ['a Sunday', '2027-01-03T12:00', '2027-01-09'],
    // Somebody reads it after the show, or before it. Either way the next one is a week away.
    ['the Saturday itself', '2027-01-02T23:30', '2027-01-09'],
    ['the end of a month', '2027-04-28T08:00', '2027-05-01'],
  ])('on %s', (_, today, show) => expect(nextSaturday(new Date(today))).toBe(show))
})

describe('what can be said to the chart', () => {
  it.each(REQUESTS.map((request) => [request.says, request] as const))('changes something where it says: %s', (_, request) => {
    const after = request.change(WRITTEN)
    expect(changesOf(WRITTEN, after).length).toBeGreaterThan(0)
    expect(after.sections.find((section) => section.id === request.at)).not.toEqual(WRITTEN.sections.find((section) => section.id === request.at))
  })

  it('can be said in any order, and all of it stays', () => {
    const forwards = REQUESTS.reduce((doc, { change }) => change(doc), WRITTEN)
    const backwards = REQUESTS.reduceRight((doc, { change }) => change(doc), WRITTEN)
    for (const doc of [forwards, backwards]) {
      expect(doc.sections[0]!.repeat).toBe(2)
      const last = doc.sections.find((section) => section.id === 'chorus-3')!
      expect(last.bars.map((bar) => bar.chords[0]!.symbol)).toEqual(['Abm7', 'Db', 'Bbm7', 'Ebm7', 'Abm7', 'Db', 'Gb', 'Gb'])
    }
  })
})

describe('the scroll', () => {
  const screen = 800
  it('begins and ends where somebody sees it', () => {
    // A scene of three screens: from when it fills the screen to when its end comes in.
    expect([0, -800, -1600, -2400].map((top) => pinned(top, 2400, screen))).toEqual([0, 0.5, 1, 1])
    expect(pinned(300, 2400, screen)).toBe(0)
    expect([800, 0, -800].map((top) => passing(top, 800, screen))).toEqual([0, 0.5, 1])
    expect(arriving(800, 400, screen)).toBe(0)
    expect(arriving(264, 400, screen)).toBe(1)
  })

  it('has somewhere to be when there is nothing to scroll', () => {
    expect(pinned(10, 800, screen)).toBe(0)
    expect(pinned(-10, 800, screen)).toBe(1)
  })

  it('eases between two moments, and holds before and after', () => {
    expect([0, 0.2, 0.8, 1].map((at) => ease(at, 0.2, 0.8))).toEqual([0, 0, 1, 1])
    expect(ease(0.5, 0.2, 0.8)).toBeCloseTo(0.5)
  })
})

describe('the silent loop', () => {
  let time = 0
  beforeEach(() => {
    time = 1000
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    vi.spyOn(performance, 'now').mockImplementation(() => time)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('goes round at its tempo', () => {
    const loop = new Loop(224, 16, () => 120)
    expect(loop.beat).toBe(16)
    time += 1000
    expect(loop.beat).toBeCloseTo(18)
    time += 103_500
    expect(loop.beat).toBeCloseTo(1)
  })

  it('keeps its place when the tempo changes', () => {
    let bpm = 120
    const loop = new Loop(224, 0, () => bpm)
    time += 1000
    expect(loop.beat).toBeCloseTo(2)
    bpm = 60
    expect(loop.beat).toBeCloseTo(2)
    time += 1000
    expect(loop.beat).toBeCloseTo(3)
  })

  it('stands still for somebody who wants less movement', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    const loop = new Loop(224, 16, () => 120)
    expect(loop.playing).toBe(false)
    expect(loop.beat).toBeNull()
  })
})

describe('the scroll as a playhead', () => {
  it('says so once for every move, and not for standing still', () => {
    const hand = new Hand(0)
    const heard = vi.fn()
    const leave = hand.subscribe(heard)
    hand.move(3)
    hand.move(3)
    expect(hand.beat).toBe(3)
    expect(heard).toHaveBeenCalledTimes(1)
    leave()
    hand.move(4)
    expect(heard).toHaveBeenCalledTimes(1)
  })
})
