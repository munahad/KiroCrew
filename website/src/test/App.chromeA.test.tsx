import { act } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { configureStore } from '@reduxjs/toolkit'
import dashboardReducer from '../store/dashboardSlice'
import chatReducer from '../store/chatSlice'
import notificationsReducer from '../store/notificationsSlice'
import instancesReducer from '../store/instancesSlice'
import App from '../App'
import { setChromeLook } from '../lib/chromeLook'
import { setEditOption } from '../lib/editOption'
import { WIDGET_ITEMS, moveItem, readPlace, readShellPlacement, resetShellLayout, setLayoutEditing } from '../lib/shellLayout'
import { EditOptionSwitcher } from '../shell/layout/editOptionSwitcher'
import { i18nT } from '../i18n/t'
import { ThemeProvider } from '../hooks/useTheme'
import { readIndexCss } from './indexCssSource'

/** Checkpoint 58: the prototype band's Chrome switch and treatment A, Shared frame. */

// Mock pages to isolate routing
vi.mock('../pages/ChatPage', () => ({ default: () => <div data-testid="chat-page">ChatPage</div> }))
vi.mock('../pages/ArtifactsPage', () => ({ default: () => <div data-testid="artifacts-page">ArtifactsPage</div> }))
vi.mock('../pages/ArtifactDetailPage', () => ({ default: () => <div data-testid="artifact-detail-page">ArtifactDetailPage</div> }))
vi.mock('../pages/ArtifactDeployPage', () => ({ default: () => <div data-testid="artifact-deploy-page">ArtifactDeployPage</div> }))
vi.mock('../pages/NotificationsPage', () => ({ default: () => <div data-testid="notifications-page">NotificationsPage</div> }))
vi.mock('../pages/KiroCrewAgentsPage', () => ({ default: () => <div data-testid="agents-page">AgentsPage</div> }))
vi.mock('../pages/ProjectsPage', () => ({ default: () => <div data-testid="projects-page">ProjectsPage</div> }))
vi.mock('../pages/LogsPage', () => ({ default: () => <div data-testid="logs-page">LogsPage</div> }))
vi.mock('../pages/SettingsPage', () => ({ default: () => <div data-testid="settings-page">SettingsPage</div> }))
vi.mock('../pages/SchedulePage', () => ({ default: () => <div data-testid="schedule-page">SchedulePage</div> }))
vi.mock('../pages/HooksPage', () => ({ default: () => <div data-testid="hooks-page">HooksPage</div> }))
vi.mock('../pages/CapabilitiesPage', () => ({ default: () => <div data-testid="capabilities-page">CapabilitiesPage</div> }))
vi.mock('../pages/KnowledgePage', () => ({ default: () => <div data-testid="knowledge-page">KnowledgePage</div> }))
vi.mock('../pages/DeveloperPage', () => ({ default: () => <div data-testid="developer-page">DeveloperPage</div> }))
vi.mock('../pages/AppsPage', () => ({ default: () => <div data-testid="apps-page">AppsPage</div> }))
vi.mock('../pages/AppPage', () => ({ default: () => <div data-testid="app-page">AppPage</div> }))
vi.mock('../pages/AppDetailPage', () => ({ default: () => <div data-testid="app-detail-page">AppDetailPage</div> }))
vi.mock('../pages/MigrationPage', () => ({ default: () => <div data-testid="migration-page">MigrationPage</div> }))
vi.mock('../pages/EmbedSettingsPage', () => ({ default: () => <div data-testid="embed-settings">EmbedSettingsPage</div> }))
vi.mock('../pages/PopoutFrame', () => ({ default: () => <div data-testid="popout-frame">PopoutFrame</div> }))
vi.mock('../pages/ArtifactPopoutFrame', () => ({ default: () => <div data-testid="artifact-popout">ArtifactPopoutFrame</div> }))
vi.mock('../hooks/useWebSocket', () => ({ useWebSocket: () => ({ subscribeLogs: () => {}, subscribeSubagents: () => {}, forceReconnect: () => {} }) }))
vi.mock('../hooks/useAgents', () => ({ useAgents: vi.fn(() => ({ agents: [{ name: 'kirocrew' }], defaultAgent: 'kirocrew' })) }))
vi.mock('../hooks/useDashboardHealthProbe', () => ({ useDashboardHealthProbe: () => {} }))
vi.mock('../providers/context', () => ({ useProvider: () => ({ id: 'acp' }) }))
vi.mock('../components/MarkdownRenderer', () => ({ default: ({ content }: { content: string }) => <span>{content}</span>, Lightbox: () => null }))
vi.mock('../api/client', () => ({
  api: {
    chatSlots: vi.fn().mockResolvedValue([]),
    notifications: vi.fn().mockResolvedValue({ notifications: [] }),
    status: vi.fn().mockResolvedValue({ uptime: '1h', sessions: 0, messages: 0, cron_jobs: 0, subagents: 0, lessons: 0 }),
    sessionsUsage: vi.fn().mockResolvedValue({ usage: { available: false } }),
    listApps: vi.fn().mockResolvedValue([]),
    system: vi.fn().mockResolvedValue({ mem_used_gb: 4.0, mem_total_gb: 16.0, cpu_pct: 25.0, disk_total_gb: 100.0, disk_free_gb: 60.0 }),
    chatSlotAgent: vi.fn().mockResolvedValue({}),
    chatSlotReasoningEffort: vi.fn().mockResolvedValue({}),
    chatSlotModel: vi.fn().mockResolvedValue({}),
    chatMode: vi.fn().mockResolvedValue({}),
    listInstances: vi.fn().mockResolvedValue({ instances: [], warm_set_cap: 5 }),
    approvals: vi.fn().mockResolvedValue([]),
  },
  isAuthBannerShown: vi.fn(() => false),
  ApiError: class extends Error { status: number; constructor(s: number, m: string) { super(m); this.status = s } },
}))

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false, media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

function renderAt(path: string) {
  const store = configureStore({
    reducer: {
      dashboard: dashboardReducer,
      chat: chatReducer,
      notifications: notificationsReducer,
      instances: instancesReducer,
    },
  })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <Provider store={store}>
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>
    </Provider>
  )
}

afterEach(() => {
  cleanup()
  act(() => setLayoutEditing(false))
  resetShellLayout()
  localStorage.clear()
})

const shell = () => screen.getByTestId('dashboard-shell')

describe('checkpoint 58: the band switch', () => {
  it('shows Chrome outside edit mode and only the Edit layout switches in edit mode', () => {
    setEditOption('panel')
    render(<MemoryRouter><EditOptionSwitcher /></MemoryRouter>)
    expect(screen.getByText(i18nT('nav.prototype_chrome_label'))).toBeTruthy()
    expect(screen.queryByText(i18nT('nav.layout_option_label'))).toBeNull()
    expect(screen.getByTestId('prototype-two-panels-link')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: i18nT('nav.prototype_chrome_a_darker') }))
    expect(localStorage.getItem('mc-prototype-chrome')).toBe('a-darker')
    act(() => setLayoutEditing(true))
    expect(screen.queryByText(i18nT('nav.prototype_chrome_label'))).toBeNull()
    expect(screen.getByText(i18nT('nav.layout_option_label'))).toBeTruthy()
    expect(screen.getByText(i18nT('nav.layout_columns_label'))).toBeTruthy()
  })
})

describe('note 30: the top bar sits on the frame in every A look', () => {
  // jsdom does not run the real cascade, so this compares selector specificity
  // from the stylesheet source, like topbarGlassLayer.test.ts.
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '')
  const specificity = (sel: string): number => {
    const s = sel.replace(/\[[^\]]*\]/g, ' .a ')
    const ids = (s.match(/#[\w-]+/g) ?? []).length
    const classes = (s.match(/\.[\w-]+|:[\w-]+/g) ?? []).length
    const types = (s.replace(/[.#:][\w-]+/g, ' ').match(/[a-z][\w-]*/gi) ?? []).length
    return ids * 10000 + classes * 100 + types
  }
  // Every selector that paints .topbar-glass with an !important background.
  const solidRules = (css: string) =>
    [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /background:[^;]*!important/.test(body))
      .flatMap(([, sel]) => sel.split(',').map(x => x.trim()).filter(x => /\.topbar-glass$/.test(x)))

  it("outranks the solid-panel rules, so a-darker's top bar is not painted the page colour", () => {
    const chromeCss = strip(readFileSync(resolve(__dirname, '../shell/chromeA.css'), 'utf8'))
    const frame = solidRules(chromeCss)
    expect(frame).toHaveLength(1)
    expect(chromeCss).toMatch(/\[data-chrome\] \{\s*background: var\(--proto-frame\) !important;/)
    expect(chromeCss).toMatch(/\[data-chrome="a-darker"\][^{]*\{\s*--proto-frame:/)
    const others = solidRules(readIndexCss())
    expect(others.length).toBeGreaterThan(0)
    for (const sel of others) expect(specificity(frame[0]), sel).toBeGreaterThan(specificity(sel))
  })
})

describe('checkpoint 58: treatment A draws the edited layout', () => {
  it('Current leaves the shell as it was', async () => {
    renderAt('/prototype/two-panels')
    await waitFor(() => expect(screen.getByTestId('prototype-two-panels-page')).toBeInTheDocument())
    expect(shell().hasAttribute('data-chrome')).toBe(false)
  })

  it('A with an empty, hidden bottom bar insets the page there, and the page side panel sits in the page panel', async () => {
    // Empty the bottom bar: outside edit mode it is then not drawn (note 12).
    for (const id of readShellPlacement().bottom) moveItem(id, null)
    for (const id of WIDGET_ITEMS) if (readPlace(id) === 'bottom') moveItem(id, null)
    setChromeLook('a-darker')
    renderAt('/prototype/two-panels')
    await waitFor(() => expect(screen.getByTestId('prototype-two-panels-page')).toBeInTheDocument())
    expect(shell().getAttribute('data-chrome')).toBe('a-darker')
    expect(shell().hasAttribute('data-chrome-no-bottom')).toBe(true)
    expect(shell().querySelector('[data-shell-bottom-bar]')).toBeNull()
    const page = shell().querySelector('[data-chrome-page]')
    expect(page?.contains(screen.getByTestId('prototype-two-panels-page'))).toBe(true)
  })

  it('checkpoint 65 (note 17): A keeps its frame in edit mode, in every option', async () => {
    setChromeLook('a-lighter')
    renderAt('/prototype/two-panels')
    await waitFor(() => expect(shell().getAttribute('data-chrome')).toBe('a-lighter'))
    for (const option of ['drag', 'panel', 'preview'] as const) {
      setEditOption(option)
      act(() => setLayoutEditing(true))
      expect(shell().getAttribute('data-chrome'), option).toBe('a-lighter')
      act(() => setLayoutEditing(false))
    }
    expect(shell().getAttribute('data-chrome')).toBe('a-lighter')
  })

  it("checkpoint 65 (note 17): option 3's drawing takes the frame and page colours", () => {
    const css = readFileSync(resolve(__dirname, '../shell/chromeA.css'), 'utf8')
    expect(css).toMatch(/\[data-chrome-drawing="a-darker"\] \{\s*--proto-frame:/)
    expect(css).toMatch(/\[data-chrome-drawing\] \{\s*background: var\(--proto-frame\) !important;/)
    expect(css).toMatch(/\[data-chrome-drawing\] \[data-drawing-page\] \{\s*background: var\(--proto-page\)/)
  })
})
