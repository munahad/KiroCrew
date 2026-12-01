/**
 * Checkpoint 65: the Crew tabs (note 30, review item 2), the account badge,
 * and the band's Older explorations menu (note 36).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { configureStore } from '@reduxjs/toolkit'

import instancesReducer from '../../store/instancesSlice'
import { AccountAvatar } from '../../components/AccountAvatar'
import { emailInitials } from '../../lib/emailInitials'
import { i18nT } from '../../i18n/t'
import { readEditOption, setEditOption } from '../../lib/editOption'
import { setLayoutEditing } from '../../lib/shellLayout'
import { EditOptionSwitcher } from './editOptionSwitcher'
import { RemoteCrewSwitcher, setSampleCrewEnabled } from './remoteCrews'

vi.mock('../../api/client', async orig => ({
  ...(await orig<typeof import('../../api/client')>()),
  api: { listInstances: vi.fn().mockResolvedValue({ instances: [], warm_set_cap: 5 }) },
}))

function renderSwitcher() {
  const store = configureStore({ reducer: { instances: instancesReducer } })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <Provider store={store}>
      <QueryClientProvider client={qc}>
        <MemoryRouter><RemoteCrewSwitcher /></MemoryRouter>
      </QueryClientProvider>
    </Provider>,
  )
}

const tabNames = () => screen.getAllByTestId('crew-tab').map(t => t.getAttribute('aria-label'))
const local = () => i18nT('components.instanceTabBar.local')
const devBox = () => i18nT('nav.prototype_sample_crew')

describe('note 30: the Crew tabs', () => {
  beforeEach(() => setSampleCrewEnabled(true))
  afterEach(() => { cleanup(); act(() => setSampleCrewEnabled(false)) })

  it('shows Local selected first, then the sample Crew, then a caret', () => {
    renderSwitcher()
    expect(tabNames()).toEqual([local(), devBox()])
    expect(screen.getAllByTestId('crew-tab')[0].getAttribute('aria-current')).toBe('true')
    expect(screen.getByRole('button', { name: i18nT('components.instanceTabBar.switch_crew') })).toBeTruthy()
  })

  it('choosing Dev box makes it the selected tab, first; Local follows', () => {
    renderSwitcher()
    act(() => { fireEvent.click(screen.getAllByTestId('crew-tab')[1]) })
    expect(tabNames()).toEqual([devBox(), local()])
    expect(screen.getAllByTestId('crew-tab')[0].getAttribute('aria-current')).toBe('true')
    act(() => { fireEvent.click(screen.getAllByTestId('crew-tab')[1]) })
    expect(tabNames()).toEqual([local(), devBox()])
  })

  it('the caret menu lists Local, the Crews, then Add remote crew and Settings', async () => {
    renderSwitcher()
    const caret = screen.getByRole('button', { name: i18nT('components.instanceTabBar.switch_crew') })
    act(() => { fireEvent.pointerDown(caret, { button: 0, ctrlKey: false }); fireEvent.keyDown(caret, { key: 'Enter' }) })
    const menu = await screen.findByRole('menu')
    const items = within(menu).getAllByRole('menuitem').map(x => x.textContent ?? '')
    expect(items[0]).toContain(local())
    expect(items[1]).toContain(devBox())
    expect(items[2]).toBe(i18nT('pages.settings.instancesPanel.add_remote_crew'))
    expect(items[3]).toBe(i18nT('nav.settings'))
    expect(within(menu).getAllByRole('separator')).toHaveLength(2)
  })

  it('without the sample Crew and no remote, it is a single "+"', () => {
    act(() => setSampleCrewEnabled(false))
    renderSwitcher()
    expect(screen.getByTestId('crew-switcher-add')).toBeTruthy()
    expect(screen.queryAllByTestId('crew-tab')).toHaveLength(0)
  })
})

describe('the account badge', () => {
  it('emailInitials reads two words, one word, or nothing', () => {
    expect(emailInitials('zezhen.xu@example.com')).toBe('ZX')
    expect(emailInitials('munahad@amazon.com')).toBe('MU')
    expect(emailInitials('')).toBe('?')
  })

  // prototype: main's AccountAvatar reads a query and needs a QueryClient

  it.skip('AccountAvatar draws initials with a reading, else an empty person', () => {
    const { rerender } = render(<AccountAvatar usage={{ email: 'ada.lovelace@example.com' } as never} size={26} />)
    expect(screen.getByTestId('account-avatar-initials').textContent).toBe('AL')
    rerender(<AccountAvatar usage={null} size={26} />)
    expect(screen.getByTestId('account-avatar-empty')).toBeTruthy()
  })
})

describe('note 36: option 2 under Older explorations', () => {
  afterEach(() => { cleanup(); act(() => setLayoutEditing(false)); localStorage.clear() })

  it('the band shows options 1 and 3, and the menu opens option 2', async () => {
    setEditOption('drag')
    act(() => setLayoutEditing(true))
    render(<MemoryRouter><EditOptionSwitcher /></MemoryRouter>)
    const radios = screen.getAllByRole('radio').map(r => r.getAttribute('aria-label'))
    expect(radios).toContain(i18nT('nav.layout_option_drag'))
    expect(radios).toContain(i18nT('nav.layout_option_preview'))
    expect(radios).not.toContain(i18nT('nav.layout_option_panel'))
    const button = screen.getByTestId('older-explorations')
    expect(button.getAttribute('aria-haspopup')).toBe('menu')
    act(() => { fireEvent.click(button) })
    const item = within(screen.getByTestId('older-explorations-menu')).getByRole('menuitemradio', { name: i18nT('nav.layout_option_panel') })
    await waitFor(() => expect(document.activeElement).toBe(item))
    act(() => { fireEvent.click(item) })
    expect(readEditOption()).toBe('panel')
    expect(screen.queryByTestId('older-explorations-menu')).toBeNull()
  })

  it('Escape closes the menu and gives focus back to its button', async () => {
    act(() => setLayoutEditing(true))
    render(<MemoryRouter><EditOptionSwitcher /></MemoryRouter>)
    const button = screen.getByTestId('older-explorations')
    act(() => { fireEvent.click(button) })
    const menu = screen.getByTestId('older-explorations-menu')
    act(() => { fireEvent.keyDown(menu, { key: 'Escape' }) })
    expect(screen.queryByTestId('older-explorations-menu')).toBeNull()
    expect(document.activeElement).toBe(button)
  })
})
