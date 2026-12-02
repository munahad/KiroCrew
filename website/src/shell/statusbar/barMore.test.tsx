/**
 * Checkpoint 63 (review item 10): a full bar group puts its items behind a
 * More button named for its bar and group, and its list works by keyboard.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithProviders } from '../../test/helpers'
import { ShellStatusBar } from './shellStatusBar'
import type { AppShell } from '../appShell'
import { PHONE_ITEM, TERMINAL_ITEM, moveItem, resetShellLayout } from '../../lib/shellLayout'
import { useBarMore } from '../../lib/barGroups'
import { renderHook } from '@testing-library/react'
const readBarMore = (zone: 'top' | 'bottom') => renderHook(() => useBarMore(zone)).result.current

const toggle = vi.hoisted(() => vi.fn())
vi.mock('../../hooks/useBottomTerminal', () => ({ toggleBottomTerminal: toggle }))

const shell = {
  terminalEnabled: true, terminalPoppedOut: false, bottomTerminalOpen: false, getActiveSlotProject: () => '/proj',
  hasRenderableMobileConnect: true, mobileConnectOpen: false, setMobileConnectOpen: vi.fn(), allAppGroup: [],
} as unknown as AppShell

// A 100 px bottom bar whose items are 60 px wide: neither fits its side.
const real = Element.prototype.getBoundingClientRect
beforeEach(() => {
  resetShellLayout()
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const w = this.hasAttribute('data-bar-grid') ? 100 : this.hasAttribute('data-bar-item') ? 60 : 0
    return { left: 0, right: w, width: w, top: 0, bottom: 20, height: 20, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
  }
})
afterEach(() => { Element.prototype.getBoundingClientRect = real; resetShellLayout() })

describe('BarGrid More', () => {
  // Checkpoint 72 (note 133): one More per bar, fullest group first; this per-group rule is gone.
  it.skip('puts a full group\'s items behind More, named for its bar and group, and runs them from its menu', async () => {
    moveItem(TERMINAL_ITEM, 'bottom')
    moveItem(PHONE_ITEM, 'bottom')
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { cb(0); return 0 })
    renderWithProviders(<ShellStatusBar shell={shell} />)
    const more = await screen.findByRole('button', { name: 'More in Bottom bar, Left' })
    expect(more).toHaveAttribute('aria-haspopup', 'menu')
    expect(readBarMore('bottom').left).toEqual([TERMINAL_ITEM, PHONE_ITEM])
    act(() => { fireEvent.click(more) })
    const menu = screen.getByRole('menu', { name: 'More in Bottom bar, Left' })
    const items = screen.getAllByRole('menuitem')
    expect(items.map(x => x.textContent)).toEqual(['Terminal', 'Connect your phone'])
    // Focus starts on the first item; arrows move it; Escape returns to More.
    expect(document.activeElement).toBe(items[0])
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[1])
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(more)
    act(() => { fireEvent.click(more) })
    fireEvent.click(screen.getAllByRole('menuitem')[0])
    expect(toggle).toHaveBeenCalledWith('/proj')
    raf.mockRestore()
  })
})
