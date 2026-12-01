/**
 * Checkpoint 66: the grouped "+" lists (note 37), Add to sidebar (note 38),
 * and the New session and Crew Board shortcuts (note 39).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

import { i18nT } from '../../i18n/t'
import { matePinId, readRailLayout, resetRailLayout, sessionPinId } from '../../lib/railLayout'
import {
  CREW_BOARD_ITEM, FEEDBACK_ITEM, NEW_CHAT_EVENT, NEW_SESSION_ITEM, PHONE_ITEM, isWindowToggle, moveItem, placesOf, readShellPlacement, requestNewChat, resetShellLayout,
} from '../../lib/shellLayout'
import { RECENT_SESSIONS, groupForAdd, sessionRecency } from './addGroups'
import { AddToSidebarItem, addToSidebar, isInSidebar, readSidebarAdded, undoSidebarAdd } from './addToSidebar'
import { notShownFor } from './areaAdd'
import { crewBoardPath, shellItemMeta } from './shellItems'

afterEach(() => { resetShellLayout(); resetRailLayout(); localStorage.clear() })

const sessions = Array.from({ length: 8 }, (_, i) => ({ key: `slot-${i}`, title: `Chat ${i}`, last_activity_ts: new Date(2026, 10, 1 + i).toISOString() }))
const bots = [{ slug: 'ada', name: 'Ada' }, { slug: 'bo', name: 'Bo' }]

describe('note 37: grouped add lists', () => {
  it('offers Bots and sessions, plus the two shortcuts, in their groups', () => {
    const items = notShownFor('sidebar', { bots, sessions })
    const groupOf = (id: string) => items.find(x => x.id === id)?.group
    expect(groupOf(matePinId('ada'))).toBe('bots')
    expect(groupOf(sessionPinId('slot-3'))).toBe('sessions')
    expect(groupOf(NEW_SESSION_ITEM)).toBe('tools')
    expect(groupOf(CREW_BOARD_ITEM)).toBe('pages')
  })

  it('never offers You-menu items', () => {
    const ids = notShownFor('top', { bots, sessions }).map(x => x.id)
    expect(ids).not.toContain(PHONE_ITEM)
    expect(ids).not.toContain(FEEDBACK_ITEM)
  })

  it('orders the groups Tools, Pages, Apps, Bots, Recent sessions, with the 5 newest sessions', () => {
    const sections = groupForAdd(notShownFor('sidebar', { bots, sessions }), '')
    expect(sections.map(s => s.group)).toEqual(['tools', 'pages', 'apps', 'bots', 'sessions'])
    const recent = sections.find(s => s.group === 'sessions')!
    expect(recent.title).toBe(i18nT('nav.layout_recent_sessions'))
    expect(recent.items).toHaveLength(RECENT_SESSIONS)
    expect(recent.items.map(x => x.label)).toEqual(['Chat 7', 'Chat 6', 'Chat 5', 'Chat 4', 'Chat 3'])
  })

  it('a search finds every session, under "Sessions"', () => {
    const sections = groupForAdd(notShownFor('sidebar', { bots, sessions }), 'chat')
    const found = sections.find(s => s.group === 'sessions')!
    expect(found.title).toBe(i18nT('nav.layout_cat_sessions'))
    expect(found.items).toHaveLength(8)
    expect(groupForAdd(notShownFor('sidebar', { bots, sessions }), 'chat 1')[0].items.map(x => x.label)).toEqual(['Chat 1'])
  })

  it('leaves out a session already placed', () => {
    moveItem(sessionPinId('slot-7'), 'top')
    expect(notShownFor('sidebar', { bots, sessions }).map(x => x.id)).not.toContain(sessionPinId('slot-7'))
  })

  it('reads recency from the last activity, then the last message, then creation', () => {
    expect(sessionRecency({ last_ts: '2026-11-02T00:00:00Z' })).toBe(Date.parse('2026-11-02T00:00:00Z'))
    expect(sessionRecency({})).toBe(0)
  })
})

describe('note 38: Add to sidebar', () => {
  it('adds a session at its default spot, once, and Undo takes it back out', () => {
    const id = sessionPinId('slot-1')
    expect(isInSidebar(id)).toBe(false)
    expect(addToSidebar(id, 'Chat 1')).toBe(true)
    expect(isInSidebar(id)).toBe(true)
    expect(readSidebarAdded()?.label).toBe('Chat 1')
    expect(addToSidebar(id, 'Chat 1')).toBe(false)
    expect(undoSidebarAdd()).toBe(true)
    expect(isInSidebar(id)).toBe(false)
  })

  it('the menu entry is disabled, with a reason, when the item is already there', () => {
    const Item = ({ onSelect, disabled, children }: { onSelect?: (e: Event) => void; disabled?: boolean; children?: ReactNode }) => (
      <button type="button" disabled={disabled} onClick={() => onSelect?.(new Event('select'))}>{children}</button>
    )
    const id = matePinId('ada')
    render(<AddToSidebarItem id={id} label="Ada" Item={Item} />)
    const entry = screen.getByRole('button')
    expect(entry.textContent).toBe(i18nT('nav.add_to_sidebar'))
    act(() => { fireEvent.click(entry) })
    expect(readRailLayout().groups.some(g => g.items.includes(id))).toBe(true)
    expect(screen.getByRole('button')).toHaveProperty('disabled', true)
    expect(screen.getByRole('button').textContent).toContain(i18nT('nav.already_in_sidebar'))
  })
})

describe('note 39: New session and Crew Board', () => {
  it('New session is an action that can go in every area and raises the new-chat event', () => {
    expect(isWindowToggle(NEW_SESSION_ITEM)).toBe(true)
    expect(placesOf(NEW_SESSION_ITEM)).toEqual(expect.arrayContaining(['sidebar', 'top', 'bottom']))
    moveItem(NEW_SESSION_ITEM, 'bottom')
    expect(readShellPlacement().bottom).toContain(NEW_SESSION_ITEM)
    const seen = vi.fn()
    window.addEventListener(NEW_CHAT_EVENT, seen)
    requestNewChat()
    window.removeEventListener(NEW_CHAT_EVENT, seen)
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it('Crew Board is a page that opens the board of the session on screen', () => {
    expect(shellItemMeta(CREW_BOARD_ITEM)?.label).toBe(i18nT('nav.layout_crew_board'))
    expect(crewBoardPath('a b')).toBe('/crew-board?conductor=a%20b')
    expect(crewBoardPath(null)).toBe('/crew-board')
    moveItem(CREW_BOARD_ITEM, 'sidebar')
    expect(isInSidebar(CREW_BOARD_ITEM)).toBe(true)
  })
})
