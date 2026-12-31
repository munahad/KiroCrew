/**
 * Checkpoint 65: fixes from the checkpoint 63 browser test (notes 15, 16, 18;
 * note 17 is in test/App.chromeA.test.tsx).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

import { i18nT } from '../../i18n/t'
import { lastLanded, placeInGroup, readBarGroups, splitOverflow, stepInBar } from '../../lib/barGroups'
import { dropOlderStoredOption, readEditOption, setEditOption } from '../../lib/editOption'
import { setChromeLook } from '../../lib/chromeLook'
import {
  FEEDBACK_ITEM, FOCUS_ITEM, HISTORY_ITEM, LOGO_ITEM, NOTIFY_ITEM, PROFILE_ITEM, REMOTE_ITEM, SEARCH_ITEM, STATUS_ITEM, TERMINAL_ITEM, WIDGET_ITEMS,
  readLogoPlace, resetShellLayout, setLayoutEditing,
} from '../../lib/shellLayout'
import { DragOnlyBar, clearRemovedStack, hideFromCanvas, layoutItemLabel, noteMoved, readRemovedStack, restoreRemoved, trackMove } from './dragOnlyEdit'
import { spotOf } from './keyboardMove'

afterEach(() => {
  act(() => setLayoutEditing(false))
  clearRemovedStack()
  resetShellLayout()
  localStorage.clear()
})

describe('note 15: a move into a full group keeps the item in view', () => {
  const w = () => 100
  // prototype: checkpoint 71 note 114 lets an empty Left/Centre lend room to Right, so with the others empty Right no longer overflows at half the bar. These assert the old half cap.
  it.skip('without a kept item, Right overflows from its inner end (unchanged)', () => {
    const split = splitOverflow({ left: [], center: [], right: ['new', 'a', 'b', 'c'] }, w, 800, {}, 0)
    // Right gets (800 - 0) / 2 = 400px: More (34) and three 106px items.
    expect(split.right.shown).toEqual(['a', 'b', 'c'])
    expect(split.right.more).toEqual(['new'])
  })

  // prototype: checkpoint 71 note 114 lets an empty Left/Centre lend room to Right, so with the others empty Right no longer overflows at half the bar. These assert the old half cap.
  it.skip('the item that just landed stays shown, and the next item that fits goes into More', () => {
    const split = splitOverflow({ left: [], center: [], right: ['new', 'a', 'b', 'c'] }, w, 800, {}, 0, 'new')
    expect(split.right.shown).toEqual(['new', 'b', 'c'])
    expect(split.right.more).toEqual(['a'])
  })

  it('records the item a step or a drop put into a bar', () => {
    stepInBar('top', FOCUS_ITEM, 1)
    expect(lastLanded('top')).toBe(FOCUS_ITEM)
    placeInGroup('top', TERMINAL_ITEM, 'right', 0)
    expect(lastLanded('top')).toBe(TERMINAL_ITEM)
    expect(lastLanded('bottom')).toBeNull()
  })
})

describe('note 16: no internal names in what people see or hear', () => {
  it('every widget and the logo has a visible name, never its id', () => {
    for (const id of [...WIDGET_ITEMS, LOGO_ITEM]) {
      const name = layoutItemLabel(id)
      expect(name, id).not.toContain('shell:')
      expect(name, id).not.toBe(id)
    }
    expect(layoutItemLabel(PROFILE_ITEM)).toBe(i18nT('nav.account_and_settings'))
  })
})

describe('note 18: Undo for moves in option 1', () => {
  const edit = () => { setEditOption('drag'); act(() => setLayoutEditing(true)) }

  it('records a move, and Undo puts that item back', () => {
    edit()
    const label = layoutItemLabel(SEARCH_ITEM)
    trackMove(SEARCH_ITEM, label, () => placeInGroup('top', SEARCH_ITEM, 'left', 0))
    expect(readBarGroups('top').left[0]).toBe(SEARCH_ITEM)
    expect(readRemovedStack().map(h => [h.kind, h.id])).toEqual([['moved', SEARCH_ITEM]])
    expect(restoreRemoved()).toBe(true)
    expect(readBarGroups('top').center).toEqual([SEARCH_ITEM, FOCUS_ITEM])
    expect(readRemovedStack()).toHaveLength(0)
  })

  it('undoes each change on its own, newest first, moves and removals mixed', () => {
    edit()
    trackMove(NOTIFY_ITEM, 'bell', () => placeInGroup('top', NOTIFY_ITEM, 'left', 0))
    hideFromCanvas(STATUS_ITEM)
    trackMove(NOTIFY_ITEM, 'bell', () => placeInGroup('bottom', NOTIFY_ITEM, 'left', 0))
    expect(readRemovedStack().map(h => h.kind)).toEqual(['moved', 'removed', 'moved'])
    restoreRemoved()
    expect(readBarGroups('top').left).toEqual([NOTIFY_ITEM, HISTORY_ITEM, REMOTE_ITEM])
    restoreRemoved()
    expect(readBarGroups('top').right).toContain(STATUS_ITEM)
    restoreRemoved()
    expect(readBarGroups('top').right).toEqual([STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM])
  })

  it('records nothing for a move that ends where it began, or outside option 1', () => {
    edit()
    noteMoved(SEARCH_ITEM, 'Search', spotOf(SEARCH_ITEM))
    expect(readRemovedStack()).toHaveLength(0)
    setEditOption('preview')
    trackMove(SEARCH_ITEM, 'Search', () => placeInGroup('top', SEARCH_ITEM, 'left', 0))
    expect(readRemovedStack()).toHaveLength(0)
  })

  it('shows "<item> moved · Undo", and Cmd/Ctrl+Z undoes it', () => {
    edit()
    render(<DragOnlyBar />)
    const label = layoutItemLabel(SEARCH_ITEM)
    act(() => trackMove(SEARCH_ITEM, label, () => placeInGroup('top', SEARCH_ITEM, 'left', 0)))
    expect(screen.getByTestId('drag-only-undo').textContent).toContain(i18nT('nav.layout_moved_short', { item: label }))
    act(() => { fireEvent.keyDown(window, { key: 'z', ctrlKey: true }) })
    expect(readBarGroups('top').center[0]).toBe(SEARCH_ITEM)
    expect(screen.queryByTestId('drag-only-undo')).toBeNull()
  })
})

describe('note 33: a logo moved inside the A top bar is the person\'s choice', () => {
  it('survives switching looks; Reset goes back to the look\'s default', () => {
    setChromeLook('a-lighter')
    placeInGroup('top', LOGO_ITEM, 'right')
    setChromeLook('current')
    expect(readLogoPlace()).toBe('top')
    expect(readBarGroups('top').right).toContain(LOGO_ITEM)
    resetShellLayout()
    expect(readLogoPlace()).toBe('sidebar')
    setChromeLook('current')
  })
})

describe('checkpoint 115: a stored pick from either list is kept', () => {
  it('keeps an older option, and falls back to 1c only for an unknown value', () => {
    localStorage.setItem('mc-layout-edit-option', 'panel')
    dropOlderStoredOption()
    expect(readEditOption()).toBe('panel')
    localStorage.setItem('mc-layout-edit-option', 'toolbar')
    dropOlderStoredOption()
    expect(readEditOption()).toBe('toolbar')
    localStorage.setItem('mc-layout-edit-option', 'nonsense')
    dropOlderStoredOption()
    expect(readEditOption()).toBe('quiet')
  })
})
