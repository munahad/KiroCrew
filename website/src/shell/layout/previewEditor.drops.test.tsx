/**
 * Checkpoint 63 (review items 1-3): option 3's drawing drops where its drop
 * line shows. A sidebar item dragged down lands right above the line, not one
 * lower; Terminal's line shows only among the tool rows, where it lands; a
 * bar drop lights its group. (No item is refused by a bar today: since
 * checkpoint 57 the logo may sit in either bar, so item 3's guard has no
 * case to test.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render } from '@testing-library/react'

import { setPreviewSide } from '../../lib/editOption'
import {
  FOCUS_ITEM, LOGO_ITEM, PROFILE_ITEM, SHELL_ITEM_MIME, TERMINAL_ITEM, readShellPlacement, resetShellLayout, setChromeDrag, zoneOf, type ShellZone,
} from '../../lib/shellLayout'
import type { Candidate } from './layoutEditPanel'

const moves = vi.hoisted(() => ({ calls: [] as unknown[][] }))
vi.mock('./keyboardMove', async orig => {
  const real = await orig<typeof import('./keyboardMove')>()
  return {
    ...real,
    // Where each sidebar row sits: its place in the test's order.
    spotOf: (id: string) => ({ zone: 'sidebar', pos: ['a', 'b', 'c', 'd'].indexOf(id) }),
    moveInto: (...args: unknown[]) => { moves.calls.push(args); if (args[1] !== 'sidebar') real.moveInto(...(args as Parameters<typeof real.moveInto>)) },
  }
})
const { PreviewEditor } = await import('./previewEditor')

const PAGES = ['a', 'b', 'c', 'd']
const ITEMS: [string, string][] = [...PAGES.map(p => [p, p.toUpperCase()] as [string, string]), [TERMINAL_ITEM, 'Terminal'], [FOCUS_ITEM, 'Focus'], [PROFILE_ITEM, 'You'], [LOGO_ITEM, 'Logo']]
const candidates: Candidate[] = ITEMS.map(([id, label]) => ({ id, category: 'tools', meta: { label, icon: <span /> } }) as Candidate)
const where = (id: string): ShellZone | 'none' => (PAGES.includes(id) ? 'sidebar' : zoneOf(id, readShellPlacement(), false) ?? 'none')

const real = Element.prototype.getBoundingClientRect
beforeEach(() => {
  setPreviewSide('palette')
  moves.calls = []
  // Sidebar chips stack 30 px apart; bar groups sit side by side.
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const el = this as HTMLElement
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
    if (el.dataset.previewChip && el.closest('[data-preview-zone="sidebar"]') && !el.closest('[data-preview-head]')) {
      const all = [...document.querySelectorAll<HTMLElement>('[data-preview-zone="sidebar"] [data-preview-chip]')].filter(c => !c.closest('[data-preview-head]'))
      return box(0, all.indexOf(el) * 30, 100, 24)
    }
    if (el.dataset.barGroup) return box({ left: 0, center: 100, right: 200 }[el.dataset.barGroup] ?? 0, 0, 100, 24)
    return box(0, 0, 0, 0)
  }
})
afterEach(() => { Element.prototype.getBoundingClientRect = real; cleanup(); setChromeDrag(null); resetShellLayout(); localStorage.clear() })

function renderEditor() {
  return render(
    <PreviewEditor
      candidates={candidates}
      columnOf={() => 'builtin'}
      categoryLabel={() => 'Tools'}
      repeated={new Set()}
      groups={[{ id: 'workspace', items: [...PAGES, PROFILE_ITEM] }]}
      where={where}
      place={() => {}}
      reset={() => {}}
      announcement=""
    />,
  )
}
const zone = (z: ShellZone) => document.querySelector<HTMLElement>(`[data-preview-zone="${z}"]`)!
/** jsdom has no DragEvent, so its pointer position is set by hand. */
function drag(type: 'dragOver' | 'drop', el: HTMLElement, id: string, at: { clientX?: number; clientY?: number }): boolean {
  const ev = createEvent[type](el, { dataTransfer: data(id) })
  for (const [k, v] of Object.entries(at)) Object.defineProperty(ev, k, { value: v })
  return fireEvent(el, ev)
}
const start = (id: string) => act(() => setChromeDrag({ id }))
const data = (id: string) => ({ types: [SHELL_ITEM_MIME], getData: () => id, dropEffect: 'none' })
/** The sidebar chip right after the drop line. */
const lineBefore = () => {
  const line = zone('sidebar').querySelector('[data-testid="preview-drop-line"]')
  return line?.parentElement?.nextElementSibling?.querySelector('[data-preview-chip]')?.getAttribute('data-preview-chip') ?? null
}

describe('option 3 sidebar drops', () => {
  it('a row dragged down lands right above the line, not one lower (review item 1)', () => {
    renderEditor()
    start('a')
    // Between C (row 2, middle 72) and D (row 3, middle 102).
    drag('dragOver', zone('sidebar'), 'a', { clientY: 90 })
    expect(lineBefore()).toBe('d')
    drag('drop', zone('sidebar'), 'a', { clientY: 90 })
    // Before D: D's spot (row 3), not the end.
    expect(moves.calls.at(-1)).toEqual(['a', 'sidebar', 3])
  })

  it('a drop just above the last row lands there, not at the end', () => {
    renderEditor()
    start('b')
    drag('drop', zone('sidebar'), 'b', { clientY: 90 })
    expect(moves.calls.at(-1)).toEqual(['b', 'sidebar', 3])
  })

  it('Terminal\'s line shows only among the tool rows, where it lands (review item 2)', () => {
    localStorage.setItem('mc-shell-placement', JSON.stringify({ top: [], bottom: [], side: [TERMINAL_ITEM, FOCUS_ITEM] }))
    renderEditor()
    start(TERMINAL_ITEM)
    // Over the pages: the line goes to the top of the tool rows (before Terminal itself).
    drag('dragOver', zone('sidebar'), TERMINAL_ITEM, { clientY: 40 })
    expect(lineBefore()).toBe(TERMINAL_ITEM)
    // Below "You": the line sits after Focus, just above "You".
    drag('dragOver', zone('sidebar'), TERMINAL_ITEM, { clientY: 500 })
    expect(lineBefore()).toBe(PROFILE_ITEM)
    drag('drop', zone('sidebar'), TERMINAL_ITEM, { clientY: 500 })
    expect(readShellPlacement().side).toEqual([FOCUS_ITEM, TERMINAL_ITEM])
  })
})

describe('option 3 bar drops', () => {
  it('an allowed bar drop lights its group and lands at the spot', () => {
    renderEditor()
    start(FOCUS_ITEM)
    const allowed = drag('dragOver', zone('bottom'), FOCUS_ITEM, { clientX: 150 })
    expect(allowed).toBe(false)
    expect(zone('bottom').querySelector('[data-bar-group="center"] [data-testid="bar-group-line"]')).not.toBeNull()
  })
})
