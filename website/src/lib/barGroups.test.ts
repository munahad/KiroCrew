/**
 * Checkpoint 62: the bars' Left / Center / Right groups and More.
 */
import { afterEach, describe, expect, it } from 'vitest'

import {
  BAR_GROUPS_KEY, barOrder, canStepInBar, groupSpotIn, placeInGroup, readBarGroups, splitOverflow, stepInBar, type BarGroups,
} from './barGroups'
import {
  FEEDBACK_ITEM, FOCUS_ITEM, HISTORY_ITEM, NOTIFY_ITEM, REMOTE_ITEM, SEARCH_ITEM, STATUS_ITEM, TERMINAL_ITEM, moveItem, resetShellLayout,
} from './shellLayout'
import { restoreLayout, snapshotLayout } from '../shell/layout/dragOnlyEdit'

afterEach(() => { resetShellLayout(); localStorage.clear() })

describe('default groups (note 8)', () => {
  it('sorts production Crew\'s top bar into Left, Center and Right, and leaves the bottom bar empty', () => {
    expect(readBarGroups('top')).toEqual({
      left: [HISTORY_ITEM, REMOTE_ITEM],
      center: [SEARCH_ITEM, FOCUS_ITEM],
      right: [STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM],
    })
    expect(readBarGroups('bottom')).toEqual({ left: [], center: [], right: [] })
  })

  it('adds with "+" or Move to at the end of the top bar\'s Right and the bottom bar\'s Left (note 2b)', () => {
    placeInGroup('top', TERMINAL_ITEM)
    expect(readBarGroups('top').right).toEqual([STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM, TERMINAL_ITEM])
    placeInGroup('bottom', SEARCH_ITEM)
    expect(readBarGroups('bottom').left).toEqual([SEARCH_ITEM])
    expect(readBarGroups('top').center).toEqual([FOCUS_ITEM])
  })
})

describe('drops (note 2)', () => {
  it('lands at the dropped index in a group', () => {
    placeInGroup('top', TERMINAL_ITEM, 'left', 1)
    expect(readBarGroups('top').left).toEqual([HISTORY_ITEM, TERMINAL_ITEM, REMOTE_ITEM])
    // A move inside its own group counts the other items.
    placeInGroup('top', HISTORY_ITEM, 'left', 2)
    expect(readBarGroups('top').left).toEqual([TERMINAL_ITEM, REMOTE_ITEM, HISTORY_ITEM])
  })

  it('reads the spot from the groups on screen, Right counting the items behind its More', () => {
    const root = document.createElement('div')
    const box = (el: HTMLElement, left: number, width: number) => { el.getBoundingClientRect = () => ({ left, right: left + width, width, top: 0, bottom: 10, height: 10, x: left, y: 0, toJSON: () => ({}) }) }
    for (const [g, left, items, hidden] of [['left', 0, ['a', 'b'], ''], ['center', 300, [], ''], ['right', 600, ['c', 'd'], 'x,y']] as const) {
      const el = document.createElement('div')
      el.dataset.barGroup = g
      el.dataset.barHiddenBefore = hidden
      box(el, left, 200)
      items.forEach((id, i) => { const c = document.createElement('div'); c.setAttribute('data-bar-item', id); box(c, left + 40 + i * 60, 40); el.appendChild(c) })
      root.appendChild(el)
    }
    expect(groupSpotIn(root, 70, null, 'data-bar-item')).toEqual({ group: 'left', index: 1 })
    expect(groupSpotIn(root, 280, null, 'data-bar-item')).toEqual({ group: 'center', index: 0 })
    expect(groupSpotIn(root, 650, null, 'data-bar-item')).toEqual({ group: 'right', index: 2 })
    // Dragged out of Right's More: that item no longer counts.
    expect(groupSpotIn(root, 650, 'x', 'data-bar-item')).toEqual({ group: 'right', index: 1 })
  })
})

describe('arrows (note 7)', () => {
  it('step within a group and cross into the next group at its edge', () => {
    expect(stepInBar('top', REMOTE_ITEM, 1)).toBe(true)
    expect(readBarGroups('top').left).toEqual([HISTORY_ITEM])
    expect(readBarGroups('top').center).toEqual([REMOTE_ITEM, SEARCH_ITEM, FOCUS_ITEM])
    expect(stepInBar('top', REMOTE_ITEM, -1)).toBe(true)
    expect(readBarGroups('top').left).toEqual([HISTORY_ITEM, REMOTE_ITEM])
    expect(stepInBar('top', STATUS_ITEM, -1)).toBe(true)
    expect(readBarGroups('top').center).toEqual([SEARCH_ITEM, FOCUS_ITEM, STATUS_ITEM])
  })

  it('stop at the bar\'s own ends', () => {
    expect(canStepInBar('top', HISTORY_ITEM, -1)).toBe(false)
    expect(canStepInBar('top', NOTIFY_ITEM, 1)).toBe(false)
    expect(stepInBar('top', NOTIFY_ITEM, 1)).toBe(false)
  })

  it('cross into an empty group', () => {
    placeInGroup('bottom', SEARCH_ITEM)
    expect(stepInBar('bottom', SEARCH_ITEM, 1)).toBe(true)
    expect(readBarGroups('bottom').center).toEqual([SEARCH_ITEM])
  })
})

describe('Cancel, Escape and Undo (note 10)', () => {
  it('restore group moves from the layout snapshot', () => {
    const before = snapshotLayout()
    placeInGroup('top', SEARCH_ITEM, 'right', 0)
    stepInBar('top', HISTORY_ITEM, 1)
    expect(barOrder('top')).not.toEqual([HISTORY_ITEM, REMOTE_ITEM, SEARCH_ITEM, FOCUS_ITEM, STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM])
    restoreLayout(before)
    expect(barOrder('top')).toEqual([HISTORY_ITEM, REMOTE_ITEM, SEARCH_ITEM, FOCUS_ITEM, STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM])
  })

  it('Reset puts the default groups back', () => {
    placeInGroup('top', SEARCH_ITEM, 'left', 0)
    resetShellLayout()
    expect(readBarGroups('top').center).toEqual([SEARCH_ITEM, FOCUS_ITEM])
  })

  it('a member moved out and back keeps its default group', () => {
    moveItem(STATUS_ITEM, null)
    expect(readBarGroups('top').right).toEqual([FEEDBACK_ITEM, NOTIFY_ITEM])
    moveItem(STATUS_ITEM, 'top')
    expect(readBarGroups('top').right).toEqual([STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM])
  })
})

describe('More (overflow)', () => {
  const w = (id: string) => ({ a: 100, b: 100, c: 100, d: 100, e: 100, f: 100, s: 200 } as Record<string, number>)[id] ?? 100
  const g = (left: string[], center: string[], right: string[]): BarGroups => ({ left, center, right })

  it('shows everything when it fits, or before the bar is laid out', () => {
    expect(splitOverflow(g(['a'], ['s'], ['b']), w, 1000).left.more).toEqual([])
    expect(splitOverflow(g(['a', 'b', 'c', 'd'], [], []), w, 0).left.more).toEqual([])
  })

  // Checkpoint 72 (note 133): one More per bar, fullest group first; this per-group rule is gone.
  it.skip('overflows from the end farthest from the bar\'s edge, keeping order', () => {
    // 800 px: Center 206, each side (800 - 206) / 2 = 297: two 106 px items and More (34).
    const split = splitOverflow(g(['a', 'b', 'c'], ['s'], ['d', 'e', 'f']), w, 800)
    expect(split.left).toEqual({ shown: ['a', 'b'], more: ['c'] })
    expect(split.right).toEqual({ shown: ['e', 'f'], more: ['d'] })
    expect(split.center).toEqual({ shown: ['s'], more: [] })
  })

  // Checkpoint 72 (note 133): one More per bar, fullest group first; this per-group rule is gone.
  it.skip('caps Center at half the bar, its extra items after the last fitting one', () => {
    const split = splitOverflow(g([], ['a', 'b', 'c', 'd'], []), w, 600)
    expect(split.center).toEqual({ shown: ['a', 'b'], more: ['c', 'd'] })
  })

  // prototype: checkpoint 71 note 114 lends a group's unused room to its neighbours, so a side with an empty neighbour no longer overflows at half the bar. This test asserts the old per-side half cap.
  it.skip('a drop into a full group lands at the spot and the last fitting item moves into More', () => {
    placeInGroup('bottom', 'pg:a')
    placeInGroup('bottom', 'pg:b')
    moveItem('pg:x', null)
    const width = () => 100
    const before = splitOverflow(readBarGroups('bottom'), width, 600)
    expect(before.left.more).toEqual([])
    placeInGroup('bottom', TERMINAL_ITEM, 'left', 1)
    const after = splitOverflow(readBarGroups('bottom'), width, 600)
    // Room for two items and More in a 300 px side.
    expect(after.left).toEqual({ shown: ['pg:a', TERMINAL_ITEM], more: ['pg:b'] })
  })

  // prototype: checkpoint 71 note 114 lends a group's unused room to its neighbours, so a side with an empty neighbour no longer overflows at half the bar. This test asserts the old per-side half cap.
  it.skip('an item dragged out of More lands where it is dropped', () => {
    placeInGroup('bottom', 'pg:a')
    placeInGroup('bottom', 'pg:b')
    placeInGroup('bottom', 'pg:c')
    const split = splitOverflow(readBarGroups('bottom'), () => 100, 600)
    expect(split.left.more).toEqual(['pg:c'])
    placeInGroup('bottom', 'pg:c', 'right', 0)
    const after = splitOverflow(readBarGroups('bottom'), () => 100, 600)
    expect(after.left.more).toEqual([])
    expect(after.right.shown).toEqual(['pg:c'])
  })
})

describe('store key (review nit 18)', () => {
  it('is the key shellLayout clears on Reset, so the two names cannot drift', () => {
    placeInGroup('top', SEARCH_ITEM, 'left', 0)
    expect(localStorage.getItem(BAR_GROUPS_KEY)).not.toBeNull()
    resetShellLayout()
    expect(localStorage.getItem(BAR_GROUPS_KEY)).toBeNull()
  })
})
