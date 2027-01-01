import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { photoUrl } from '../src/features/people/photo'

describe('where a picture is', () => {
  beforeEach(() => vi.stubGlobal('window', { location: { hostname: 'localhost' } }))
  afterEach(() => vi.unstubAllGlobals())

  it('is the app itself for what comes with it, and the page for what was only just taken', () => {
    expect(photoUrl('/assets/ines-abc123.webp')).toBe('/assets/ines-abc123.webp')
    expect(photoUrl('data:image/webp;base64,AAAA')).toBe('data:image/webp;base64,AAAA')
  })

  it('is always the storage for what somebody saved, and never another site', () => {
    for (const path of ['someone/me.webp', '//elsewhere.example/me.webp', '/elsewhere/me.webp', 'https://elsewhere.example/me.webp'])
      expect(photoUrl(path)).toMatch(/^https?:\/\/[^/]+\/storage\/v1\/object\/public\/photos\//)
  })
})
