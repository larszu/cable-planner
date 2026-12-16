import { describe, expect, it } from 'vitest'
import { absturzDialog, istAbsturz } from '../src/main/util/rendererAbsturz'

describe('Renderer-Absturz: Dialog statt leerem Fenster', () => {
  it('ein gewolltes Ende ist kein Absturz', () => {
    expect(istAbsturz('clean-exit')).toBe(false)
    for (const r of ['crashed', 'killed', 'oom', 'launch-failed', 'integrity-failure', 'abnormal-exit']) {
      expect(istAbsturz(r)).toBe(true)
    }
  })

  it('deutsche Systemsprache: deutscher Text, Knopf 0 laedt neu', () => {
    const d = absturzDialog('de-DE', 'crashed', 5)
    expect(d.buttons).toEqual(['Neu laden', 'Beenden'])
    expect(d.defaultId).toBe(0)
    expect(d.cancelId).toBe(1)
    expect(d.detail).toContain('crashed, exit code 5')
  })

  it('jede andere Sprache: Englisch', () => {
    for (const loc of ['en-US', 'fr', '']) {
      expect(absturzDialog(loc, 'oom', 1).buttons).toEqual(['Reload', 'Quit'])
    }
  })
})
