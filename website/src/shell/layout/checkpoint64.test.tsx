/**
 * Checkpoint 64: the A frames' logo leads the top bar (note 12), and the
 * band's sample page button is an on/off switch (note 13).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

import { i18nT } from '../../i18n/t'
import { placeInGroup, readBarGroups } from '../../lib/barGroups'
import { PROTOTYPE_TWO_PANELS_PATH, setChromeLook } from '../../lib/chromeLook'
import {
  HISTORY_ITEM, LOGO_ITEM, REMOTE_ITEM, TERMINAL_ITEM, moveItem, readLogoPlace, resetShellLayout,
} from '../../lib/shellLayout'
import { EditOptionSwitcher } from './editOptionSwitcher'

afterEach(() => { resetShellLayout(); localStorage.clear() })

describe('note 12: the logo in the A frames', () => {
  it('starts at the sidebar head in Current', () => {
    setChromeLook('current')
    expect(readLogoPlace()).toBe('sidebar')
    expect(readBarGroups('top').left).toEqual([HISTORY_ITEM, REMOTE_ITEM])
  })

  it('starts first in the top bar\'s Left group in both A frames: logo, Back/Forward, Crews', () => {
    for (const look of ['a-lighter', 'a-darker'] as const) {
      setChromeLook(look)
      expect(readLogoPlace()).toBe('top')
      expect(readBarGroups('top').left).toEqual([LOGO_ITEM, HISTORY_ITEM, REMOTE_ITEM])
    }
  })

  it('still leads Left when the person has already rearranged the top bar', () => {
    placeInGroup('top', TERMINAL_ITEM, 'left', 0)
    setChromeLook('a-lighter')
    expect(readBarGroups('top').left).toEqual([LOGO_ITEM, TERMINAL_ITEM, HISTORY_ITEM, REMOTE_ITEM])
  })

  it('keeps a place the person chose in Edit layout, in every look', () => {
    setChromeLook('a-darker')
    moveItem(LOGO_ITEM, 'sidebar')
    expect(readLogoPlace()).toBe('sidebar')
    expect(readBarGroups('top').left).not.toContain(LOGO_ITEM)
    moveItem(LOGO_ITEM, null)
    expect(readLogoPlace()).toBe('none')
    setChromeLook('current')
    moveItem(LOGO_ITEM, 'top')
    setChromeLook('a-lighter')
    setChromeLook('current')
    expect(readLogoPlace()).toBe('top')
  })

  it('Reset goes back to the look\'s default', () => {
    setChromeLook('a-lighter')
    moveItem(LOGO_ITEM, 'sidebar')
    resetShellLayout()
    expect(readLogoPlace()).toBe('top')
  })
})

function Where() {
  const loc = useLocation()
  return <div data-testid="where">{loc.pathname}</div>
}

describe('note 13: "Sample page with a side panel" is an on/off switch', () => {
  it('opens the sample page, shows as selected there, and a second click returns to the page before', () => {
    render(
      <MemoryRouter initialEntries={['/schedule']}>
        <EditOptionSwitcher />
        <Routes><Route path="*" element={<Where />} /></Routes>
      </MemoryRouter>,
    )
    const button = screen.getByTestId('prototype-two-panels-link')
    expect(button.textContent).toBe(i18nT('nav.prototype_two_panels_link'))
    expect(button.getAttribute('aria-pressed')).toBe('false')
    act(() => { fireEvent.click(button) })
    expect(screen.getByTestId('where').textContent).toBe(PROTOTYPE_TWO_PANELS_PATH)
    expect(screen.getByTestId('prototype-two-panels-link').getAttribute('aria-pressed')).toBe('true')
    act(() => { fireEvent.click(screen.getByTestId('prototype-two-panels-link')) })
    expect(screen.getByTestId('where').textContent).toBe('/schedule')
    expect(screen.getByTestId('prototype-two-panels-link').getAttribute('aria-pressed')).toBe('false')
  })

  it('opened straight onto the sample page, a click goes to the start page', () => {
    render(
      <MemoryRouter initialEntries={[PROTOTYPE_TWO_PANELS_PATH]}>
        <EditOptionSwitcher />
        <Routes><Route path="*" element={<Where />} /></Routes>
      </MemoryRouter>,
    )
    act(() => { fireEvent.click(screen.getByTestId('prototype-two-panels-link')) })
    expect(screen.getByTestId('where').textContent).toBe('/')
  })
})
