// Die CSP der App darf nicht auf fremde Dokumente (OSM-Rahmen, #952) gelegt werden.
import { describe, expect, it } from 'vitest'
import { eigeneAntwort } from '../src/main/cspGeltung'

describe('eigeneAntwort', () => {
  it('die eigene Seite bekommt die Policy', () => {
    expect(eigeneAntwort('file:///Applications/Cable%20Planner/index.html')).toBe(true)
  })
  it('der OSM-Rahmen und andere fremde Antworten nicht', () => {
    expect(eigeneAntwort('https://www.openstreetmap.org/export/embed.html?bbox=1,2,3,4')).toBe(false)
    expect(eigeneAntwort('https://nominatim.openstreetmap.org/search?q=x')).toBe(false)
    expect(eigeneAntwort('http://127.0.0.1:4192/stream')).toBe(false)
  })
})
