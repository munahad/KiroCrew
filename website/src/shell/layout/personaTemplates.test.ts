/**
 * Checkpoint 124: Layout based keeps the five templates; Persona based lists
 * four persona templates, each a sidebar built from Molly's notes.
 */
import { afterEach, describe, expect, it } from 'vitest'

import { i18nT } from '../../i18n/t'
import { readRailLayout } from '../../lib/railLayout'
import { CREW_BOARD_ITEM, TERMINAL_ITEM, readShellPlacement, resetShellLayout } from '../../lib/shellLayout'
import { templatesFor } from './toolbarEdit'

afterEach(() => { resetShellLayout(); localStorage.clear() })

const groupsAfter = (key: string) => {
  templatesFor('persona').find(t => t.key === key)!.apply()
  return Object.fromEntries(readRailLayout().groups.map(g => [g.id, g.items]))
}

describe('template sets', () => {
  it('Layout based has the five; Persona based has Developer, Software manager, Designer, PM', () => {
    expect(templatesFor('layout').map(t => i18nT(t.nameKey))).toEqual(['Simplest', 'Compact', 'All in top bar', 'All in sidebar', 'Chat focused'])
    expect(templatesFor('persona').map(t => i18nT(t.nameKey))).toEqual(['Developer', 'Software manager', 'Designer', 'PM'])
  })

  it('Developer: Sessions first, Crew Board next, Terminal kept', () => {
    const g = groupsAfter('p-dev')
    expect(g.workspace.slice(0, 2)).toEqual(['chat', CREW_BOARD_ITEM])
    expect(g.apps).toContain('demo-app:dev-fleet')
    expect(readShellPlacement().side).toContain(TERMINAL_ITEM)
  })

  it('Software manager: Schedule first, files last, no Terminal', () => {
    const g = groupsAfter('p-mgr')
    expect(g.workspace[0]).toBe('schedule')
    expect(g.workspace[g.workspace.length - 1]).toBe('artifacts')
    expect(readShellPlacement().side).not.toContain(TERMINAL_ITEM)
  })

  it('Designer: files right after Sessions, Design Critique pinned; PM: files first', () => {
    const d = groupsAfter('p-design')
    expect(d.workspace.slice(0, 2)).toEqual(['chat', 'artifacts'])
    expect(d.apps[0]).toBe('demo-app:design-critique')
    const p = groupsAfter('p-pm')
    expect(p.workspace[0]).toBe('artifacts')
    // Items a template leaves out are hidden, so Add offers them.
    expect(readRailLayout().hidden).toContain('demo-app:standup-bot')
  })
})
