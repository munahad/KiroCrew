/** Checkpoint 67: fixes from the checkpoint 65-66 code review (notes 43, 45-47, 51). */
import { afterEach, describe, expect, it } from 'vitest'
import { act } from '@testing-library/react'

import { i18nT } from '../../i18n/t'
import { lastLanded, readBarGroups, stepInBar } from '../../lib/barGroups'
import { setChromeLook } from '../../lib/chromeLook'
import { setEditOption } from '../../lib/editOption'
import { readRailLayout, resetRailLayout, sessionPinId } from '../../lib/railLayout'
import { LOGO_ITEM, NOTIFY_ITEM, moveItem, readLogoPlace, resetShellLayout, setLayoutEditing } from '../../lib/shellLayout'
import { addToSidebar, isInSidebar, readSidebarAdded, undoSidebarAdd } from './addToSidebar'
import { notShownFor } from './areaAdd'
import { clearRemovedStack, readRemovedStack } from './dragOnlyEdit'
import { registerSidebarGroups } from './keyboardMove'

afterEach(() => { act(() => setLayoutEditing(false)); clearRemovedStack(); undoSidebarAdd(); resetShellLayout(); resetRailLayout(); setChromeLook('current'); localStorage.clear() })

describe('note 45: an arrow press that does not move changes nothing', () => {
  it('a logo at the bar end is not stored as a choice, and is not "landed"', () => {
    setChromeLook('a-lighter')
    expect(readBarGroups('top').left[0]).toBe(LOGO_ITEM)
    expect(stepInBar('top', LOGO_ITEM, -1)).toBe(false)
    expect(lastLanded('top')).toBeNull()
    setChromeLook('current')
    expect(readLogoPlace()).toBe('sidebar')
  })
})

describe('note 46: the landed item is forgotten', () => {
  it('when edit mode ends and on Reset', () => {
    act(() => setLayoutEditing(true))
    stepInBar('top', NOTIFY_ITEM, -1)
    expect(lastLanded('top')).toBe(NOTIFY_ITEM)
    act(() => setLayoutEditing(false))
    expect(lastLanded('top')).toBeNull()
    stepInBar('top', NOTIFY_ITEM, -1)
    resetShellLayout()
    expect(lastLanded('top')).toBeNull()
  })
})

describe('note 43: session names in the "+" lists', () => {
  it('an untitled session shows the untitled label, never its key', () => {
    const items = notShownFor('sidebar', { bots: [], sessions: [{ key: 'slot-abcdef123456' }] })
    const x = items.find(i => i.id === sessionPinId('slot-abcdef123456'))!
    expect(x.label).toBe(i18nT('pages.artifactDetailPage.untitled_session'))
    expect(x.detail).toBe('123456')
  })
})

describe('notes 47 and 51: Add to sidebar', () => {
  it('in option 1 edit mode it joins option 1 Undo, with no separate message', () => {
    setEditOption('drag')
    act(() => setLayoutEditing(true))
    const id = sessionPinId('slot-1')
    moveItem(id, 'top')
    // The sidebar column registers its groups as it draws (keyboardMove.tsx).
    const draw = () => registerSidebarGroups(readRailLayout().groups)
    draw()
    expect(addToSidebar(id, 'Chat 1')).toBe(true)
    expect(isInSidebar(id)).toBe(true)
    expect(readSidebarAdded()).toBeNull()
    expect(readRemovedStack().map(h => h.kind)).toEqual(['moved'])
  })

  it('outside edit mode, an item from a bar is said to have moved', () => {
    const id = sessionPinId('slot-2')
    moveItem(id, 'top')
    addToSidebar(id, 'Chat 2')
    expect(readSidebarAdded()?.moved).toBe(true)
    undoSidebarAdd()
    addToSidebar(sessionPinId('slot-3'), 'Chat 3')
    expect(readSidebarAdded()?.moved).toBe(false)
  })
})
