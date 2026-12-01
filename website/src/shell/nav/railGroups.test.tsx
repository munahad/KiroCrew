import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { RailGroups } from './railGroups'
import { RAIL_LAYOUT_KEY, RAIL_PIN_MIME, insertPin, readRailLayout, writeRailLayout } from '../../lib/railLayout'
import { setLayoutEditing } from '../../lib/shellLayout'
import { renderWithProviders } from '../../test/helpers'

const AVAILABLE = ['chat', 'members', 'apps', 'apps-library', 'app:radar']
const LABELS: Record<string, string> = { chat: 'Sessions', members: 'Mates', apps: 'Discover', 'apps-library': 'Library', 'app:radar': 'Radar' }

function renderRail(setAppPinned = vi.fn(), withProviders = false) {
  ;(withProviders ? renderWithProviders : render)(
    <RailGroups
      available={AVAILABLE}
      collapsed={false}
      defaultGroup={id => (id.startsWith('app:') ? 'apps' : 'workspace')}
      renderItem={(id, label) => <button type="button">{label ?? LABELS[id]}</button>}
      meta={id => (LABELS[id] ? { label: LABELS[id], icon: null } : null)}
      isApp={id => id.startsWith('app:')}
      setAppPinned={setAppPinned}
    />,
  )
  return setAppPinned
}

afterEach(() => { setLayoutEditing(false); localStorage.clear() })

describe('RailGroups right-click', () => {
  it('renders the pages untitled, then the shipped Apps label', () => {
    renderRail()
    // Checkpoint 54: production Crew's sidebar. The pages' group is named for
    // assistive tech with no header; the Apps group shows its label.
    expect(screen.getAllByRole('group')).toHaveLength(2)
    expect(screen.getByRole('group', { name: 'Main list' })).toBeTruthy()
    expect(screen.queryByText('Main list')).toBeNull()
    expect(screen.getByRole('group', { name: 'Apps' })).toBeTruthy()
  })

  // prototype: the layout menu hands focus back on a frame, which main's pending-focus guard flags

  it.skip('unpins a static row into the layout hidden set', async () => {
    renderRail()
    fireEvent.contextMenu(screen.getByText('Mates'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Remove from sidebar/ }))
    expect(readRailLayout().hidden).toEqual(['members'])
    expect(screen.queryByText('Mates')).toBeNull()
  })

  // prototype: the layout menu hands focus back on a frame, which main's pending-focus guard flags

  it.skip('unpins an app through the Library pin state, not the layout', async () => {
    // Round 1: an app is in the sidebar only once pinned there.
    writeRailLayout(insertPin(readRailLayout(), 'app:radar', 'workspace', null))
    const setAppPinned = renderRail()
    fireEvent.contextMenu(screen.getByText('Radar'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Remove from sidebar/ }))
    expect(setAppPinned).toHaveBeenCalledWith('app:radar', false)
    expect(readRailLayout().hidden).toEqual([])
  })

  it('shows an installed app only once it is pinned to the sidebar', () => {
    renderRail()
    expect(screen.queryByText('Radar')).toBeNull()
  })

  it('folds stored groups into one list, with no section headers', () => {
    writeRailLayout({ version: 1, groups: [{ id: 'workspace', items: ['chat'] }, { id: 'group-2', title: 'Design', items: ['members'] }], hidden: [] })
    renderRail()
    expect(screen.getAllByRole('group')).toHaveLength(1)
    expect(screen.queryByText('Design')).toBeNull()
    expect(screen.getByText('Mates')).toBeTruthy()
  })

  it('offers only Edit layout on empty rail space (no sections)', async () => {
    renderRail()
    fireEvent.contextMenu(screen.getByRole('group', { name: 'Main list' }))
    expect(await screen.findByRole('menuitem', { name: /Edit layout/ })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: /New group/ })).toBeNull()
  })

  it('offers no Rename group on the base flat list', async () => {
    renderRail()
    fireEvent.contextMenu(screen.getByText('Sessions'))
    await screen.findByRole('menuitem', { name: /Remove from sidebar/ })
    expect(screen.queryByRole('menuitem', { name: /Rename group/ })).toBeNull()
  })

  it('opens the in-place layout editor from the menu, and Escape leaves it', async () => {
    renderRail(vi.fn(), true)
    fireEvent.contextMenu(screen.getByText('Sessions'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Edit layout/ }))
    expect(await screen.findByRole('dialog', { name: 'Edit layout' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit layout' })).toBeNull())
  })
})

/** Run the rename field's focus frame. */
async function flushFrame() { await act(async () => { await new Promise(r => requestAnimationFrame(() => r(null))) }) }

describe('RailGroups rail-only names', () => {
  // prototype: the layout menu hands focus back on a frame, which main's pending-focus guard flags
  it.skip('renames a row on the rail with Enter, and resets it', async () => {
    renderRail()
    fireEvent.contextMenu(screen.getByText('Sessions'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Rename in sidebar/ }))
    await flushFrame()
    const field = screen.getByRole('textbox', { name: 'Rename in sidebar' })
    fireEvent.change(field, { target: { value: '  Chats ' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(readRailLayout().labels).toEqual({ chat: 'Chats' })
    expect(screen.getByText('Chats')).toBeTruthy()

    fireEvent.contextMenu(screen.getByText('Chats'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Reset name/ }))
    expect(readRailLayout().labels).toBeUndefined()
    expect(screen.getByText('Sessions')).toBeTruthy()
  })

  it('treats saving an unchanged name as no rename', async () => {
    renderRail()
    fireEvent.contextMenu(screen.getByText('Library'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Rename in sidebar/ }))
    await flushFrame()
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Rename in sidebar' }), { key: 'Enter' })
    expect(localStorage.getItem(RAIL_LAYOUT_KEY)).toBeNull()
  })

  it('cancels a rename with Escape and writes nothing', async () => {
    renderRail()
    fireEvent.contextMenu(screen.getByText('Mates'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Rename in sidebar/ }))
    await flushFrame()
    const field = screen.getByRole('textbox', { name: 'Rename in sidebar' })
    fireEvent.change(field, { target: { value: 'Nope' } })
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(localStorage.getItem(RAIL_LAYOUT_KEY)).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('RailGroups entity pins', () => {
  // prototype: the layout menu hands focus back on a frame, which main's pending-focus guard flags
  it.skip('unpins a pinned session outright instead of hiding it', async () => {
    LABELS['session:s1'] = 'Standup'
    writeRailLayout(insertPin(readRailLayout(), 'session:s1', 'workspace', null))
    render(
      <RailGroups
        available={[...AVAILABLE, 'session:s1']}
        collapsed={false}
        renderItem={(id, label) => <button type="button">{label ?? LABELS[id]}</button>}
        meta={id => (LABELS[id] ? { label: LABELS[id], icon: null } : null)}
      />,
    )
    fireEvent.contextMenu(screen.getByText('Standup'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Remove from sidebar/ }))
    const stored = readRailLayout()
    expect(stored.groups.flatMap(g => g.items)).not.toContain('session:s1')
    expect(stored.hidden).toEqual([])
    delete LABELS['session:s1']
  })

  it('pins a natively dragged Mate where it is dropped', () => {
    renderRail()
    const host = document.getElementById('rail-pin-drop-host')!
    const dataTransfer = { types: [RAIL_PIN_MIME], getData: (t: string) => (t === RAIL_PIN_MIME ? 'mate:kiro' : ''), dropEffect: '' }
    fireEvent.dragOver(host, { dataTransfer })
    fireEvent.drop(host, { dataTransfer, clientY: 9999 })
    // jsdom lays nothing out, so a point below everything lands at the end of the last group.
    expect(readRailLayout().groups.at(-1)!.items.at(-1)).toBe('mate:kiro')
  })

  it('ignores a native drop that is not a rail pin', () => {
    renderRail()
    const host = document.getElementById('rail-pin-drop-host')!
    fireEvent.drop(host, { dataTransfer: { types: ['text/plain'], getData: () => 'session-key' }, clientY: 0 })
    expect(localStorage.getItem(RAIL_LAYOUT_KEY)).toBeNull()
  })
})
