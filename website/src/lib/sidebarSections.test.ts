/**
 * Checkpoint 122 (cp121 test findings 1-3): a user section and its items
 * stay together, and what the column draws always matches each group.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { fitsSection, readRailLayout, withoutPinnedMates, writeRailLayout, type RailGroup } from './railLayout'
import { columnIdsOf, columnOrder, lastPageRow, moveSection, moveToSection, packToGroups, placeSectionTitle, readSidebarRows, regroupFlat, resolveColumn, userSectionAtRow } from './sidebarGrid'
import { restoreLayout, snapshotLayout } from '../shell/layout/dragOnlyEdit'

const G: RailGroup[] = [
  { id: 'workspace', items: ['chat', 'members', 'schedule', 'artifacts'] },
  { id: 'section-1', title: 'Focus', items: ['apps', 'session:demo-chat-1'] },
  { id: 'apps', items: ['apps-library', 'demo-app:release-notes'] },
]
const groups = () => readRailLayout().groups
/** The groups as the column draws them: read off the drawn order. */
const drawn = () => regroupFlat(columnOrder(columnIdsOf(groups())), groups()).map(g => ({ id: g.id, items: g.items }))
const stored = () => groups().map(g => ({ id: g.id, items: g.items }))

beforeEach(() => { localStorage.clear(); writeRailLayout({ version: 1, groups: G, hidden: [] }) })
afterEach(() => localStorage.clear())

describe('a user section moves with its items (finding 1 and 2)', () => {
  it('Move down swaps it with Apps; its items stay in it, and the drawn rows agree', () => {
    expect(moveSection(G, 'section-1', 1)).toBe(true)
    expect(stored().map(g => g.id)).toEqual(['workspace', 'apps', 'section-1'])
    expect(stored().find(g => g.id === 'section-1')!.items).toEqual(['apps', 'session:demo-chat-1'])
    expect(drawn()).toEqual(stored())
    // Every row is still drawn: none lost.
    expect(columnOrder(columnIdsOf(groups()))).toEqual([
      'chat', 'members', 'schedule', 'artifacts',
      'rail-group:apps', 'apps-library', 'demo-app:release-notes',
      'rail-group:section-1', 'apps', 'session:demo-chat-1',
    ])
  })

  it('Move up puts it back, and Undo (the layout snapshot) restores it too', () => {
    const before = snapshotLayout()
    moveSection(G, 'section-1', 1)
    expect(moveSection(groups(), 'section-1', -1)).toBe(true)
    expect(stored().map(g => g.id)).toEqual(['workspace', 'section-1', 'apps'])
    expect(drawn()).toEqual(stored())
    moveSection(groups(), 'section-1', 1)
    restoreLayout(before)
    expect(stored()).toEqual(G.map(g => ({ id: g.id, items: g.items })))
  })

  it('a section made from an item draws its title above Apps with the item under it', () => {
    const start: RailGroup[] = [{ id: 'workspace', items: ['chat', 'schedule'] }, { id: 'apps', items: ['apps', 'apps-library'] }]
    writeRailLayout({ version: 1, groups: start, hidden: [] })
    const withSection = [start[0], { id: 'section-1', title: 'Focus', items: [] }, start[1]]
    writeRailLayout({ version: 1, groups: withSection, hidden: [] })
    placeSectionTitle(withSection, 'section-1')
    moveToSection(groups(), 'apps', 'section-1')
    expect(stored()).toEqual([{ id: 'workspace', items: ['chat', 'schedule'] }, { id: 'section-1', items: ['apps'] }, { id: 'apps', items: ['apps-library'] }])
    expect(drawn()).toEqual(stored())
    expect(readSidebarRows()['rail-group:section-1']).toBeLessThan(readSidebarRows().apps)
  })
})

describe('checkpoint 123 (cp122 test)', () => {
  it('1: a built-in page dropped in a section is refused, so the drop changes nothing', () => {
    packToGroups(G)
    const at = resolveColumn(columnIdsOf(G), readSidebarRows(), 16)
    const before = JSON.stringify([readSidebarRows(), stored()])
    // Just under the section title, and among its rows: both inside the section.
    expect(userSectionAtRow(G, at, at['rail-group:section-1'] + 1)).toBe('section-1')
    expect(userSectionAtRow(G, at, at['session:demo-chat-1'])).toBe('section-1')
    expect(fitsSection('schedule')).toBe(false)
    // The column refuses before it writes anything (sidebarColumn.tsx onDrop).
    expect(JSON.stringify([readSidebarRows(), stored()])).toBe(before)
    // A row in the main list, or the Apps section, is not a user section.
    expect(userSectionAtRow(G, at, at.artifacts)).toBeNull()
    expect(userSectionAtRow(G, at, at['apps-library'])).toBeNull()
  })

  it('2: the starred Bots draw after the last page as drawn, never above a page', () => {
    packToGroups(G)
    expect(lastPageRow(readRailLayout())).toBe('artifacts')
    // Schedule moved below Artifacts: the Bots list follows it.
    const rows = readSidebarRows()
    localStorage.setItem('mc-sidebar-rows', JSON.stringify({ ...rows, schedule: rows.artifacts, artifacts: rows.schedule }))
    expect(lastPageRow(readRailLayout())).toBe('schedule')
  })

  it('3: a starred Bot with its own sidebar row is not listed a second time under Bots', () => {
    const starred = [{ slug: 'mate', name: 'Mate' }, { slug: 'other', name: 'Other' }]
    expect(withoutPinnedMates(starred, readRailLayout()).map(m => m.slug)).toEqual(['mate', 'other'])
    writeRailLayout({ version: 1, groups: [G[0], { ...G[1], items: [...G[1].items, 'mate:mate'] }, G[2]], hidden: [] })
    expect(withoutPinnedMates(starred, readRailLayout()).map(m => m.slug)).toEqual(['other'])
  })

  it('3: a pinned row added at its group\'s end stays put when a section is made', () => {
    packToGroups(G)
    // Add to sidebar joins the main list's end in the rows too (addToSidebar.tsx).
    moveToSection(groups(), 'mate:mate', 'workspace')
    const where = () => columnOrder(columnIdsOf(groups())).indexOf('mate:mate')
    const at = where()
    expect(columnOrder(columnIdsOf(groups()))[at - 1]).toBe('artifacts')
    const withNew = [groups()[0], { id: 'section-2', title: 'New', items: [] }, ...groups().slice(1)]
    writeRailLayout({ version: 1, groups: withNew, hidden: [] })
    placeSectionTitle(withNew, 'section-2')
    expect(where()).toBe(at)
    expect(stored()[0].items).toContain('mate:mate')
  })
})

describe('Move to Apps (finding 3)', () => {
  it('puts the app back in the Apps section and keeps every other item', () => {
    moveToSection(G, 'apps', 'apps')
    expect(stored()).toEqual([
      { id: 'workspace', items: ['chat', 'members', 'schedule', 'artifacts'] },
      { id: 'section-1', items: ['session:demo-chat-1'] },
      { id: 'apps', items: ['apps-library', 'demo-app:release-notes', 'apps'] },
    ])
    expect(drawn()).toEqual(stored())
  })

  it('a session moved to the main list lands at its end, before any section', () => {
    moveToSection(G, 'session:demo-chat-1', null)
    expect(stored()[0].items).toEqual(['chat', 'members', 'schedule', 'artifacts', 'session:demo-chat-1'])
    expect(drawn()).toEqual(stored())
  })
})
