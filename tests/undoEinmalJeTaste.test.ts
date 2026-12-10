// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { projectHistory, useUndoRedoShortcuts } from '../src/renderer/store/projectHistory'
import { useHotkeys } from '../src/renderer/lib/hotkeys'

// 2026-12-01 (#1423) — ein Strg+Z nahm zwei Schritte zurueck: der feste
// Lauscher (`useUndoRedoShortcuts`) und die anpassbaren Kuerzel
// (`useHotkeys`, Vorgabe `undo: 'Ctrl+Z'`) hingen beide am `window`, und
// `preventDefault` haelt den zweiten nicht auf. Reihenfolge wie in App.tsx.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const Beide = () => {
  useUndoRedoShortcuts()
  useHotkeys({ undo: 'Ctrl+Z', redo: 'Ctrl+Y' }, { undo: () => projectHistory.undo(), redo: () => projectHistory.redo() })
  return null
}

describe('Strg+Z ist ein Schritt', () => {
  it('ein Tastendruck ruft undo() genau einmal', async () => {
    const undo = vi.spyOn(projectHistory, 'undo').mockImplementation(() => {})
    const redo = vi.spyOn(projectHistory, 'redo').mockImplementation(() => {})
    const ziel = document.createElement('div')
    document.body.appendChild(ziel)
    const root = createRoot(ziel)
    await act(async () => root.render(createElement(Beide)))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }))
    expect(undo).toHaveBeenCalledTimes(1)
    expect(redo).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
  })
})
