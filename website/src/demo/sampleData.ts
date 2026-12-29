/**
 * Invented sample answers for the demo build's in-page gateway
 * (./demoBackend.ts). Every name and value here is made up for the demo: no
 * real people, accounts, sessions, hosts or documents.
 *
 * `sampleResponse` returns the JSON body for a GET, or `undefined` when the
 * demo has no answer, which the page receives as a 404 ("Not in this demo").
 * Chat is left out: the one session is an empty "Sample chat" so the window
 * has something to open, and nothing typed into it goes anywhere.
 */

const prerequisite = {
  platform: 'darwin',
  installed: true,
  authenticated: true,
  ready: true,
  initial_setup_complete: true,
  repair_required: false,
  docs_url: '',
  login_command: '',
  sso_login_command: '',
  bundled_cli: false,
  setup_allowed: true,
  enterprise_login_required: false,
  sandbox_unavailable: false,
  sandbox_backend_available: true,
  sandbox_failure_kind: '',
  sandbox_detail: '',
  sandbox_remedy: '',
  missing_agent_specs: [],
  agent_spec_repair_error: '',
  rejected_agent_specs: [],
  acp_supported: true,
}

/** Sessions the demo window lists. Starts with one empty sample chat. */
const demoSlots: Array<Record<string, unknown>> = []
let demoSlotCount = 0

function newDemoSlot(title: string): Record<string, unknown> {
  demoSlotCount += 1
  const now = new Date().toISOString()
  const slot = {
    key: `demo-chat-${demoSlotCount}`,
    title,
    agent: 'kirocrew',
    running: false,
    messages: 0,
    tags: [],
    last_ts: now,
    created: now,
  }
  demoSlots.push(slot)
  return slot
}
/** The session list, seeded with the sample chat on first read. A function,
 *  not a module-level call, so the stock build keeps none of this. */
function sessions(): Array<Record<string, unknown>> {
  if (demoSlotCount === 0) newDemoSlot('Sample chat')
  return demoSlots
}

const emptySlotDetail = (key: string) => ({
  key,
  messages: [],
  running: false,
  stopping: false,
  has_more: false,
  total: 0,
  next_before: 0,
  queue: [],
})

const sampleBot = { name: 'Mate', slug: 'mate', display_name: 'Mate', slot_key: '', running: false, starred: true, star_order: 1, capability: '' }

type Answer = (query: URLSearchParams, match: RegExpMatchArray) => unknown

const empty = () => []

const ROUTES: Record<string, Answer> = {
  '/api/kiro-prerequisite': () => prerequisite,
  '/api/dashboard/config': () => ({ restore_sessions: false, restore_window_minutes: 30, merge_queued_messages: false }),
  '/api/config/kirocrew': () => ({}),
  '/api/chat/slots': () => sessions(),
  '/api/chat/folders': empty,
  '/api/chat/tags': empty,
  '/api/chat/tag-columns': empty,
  '/api/chat/slots/unrestored': () => ({ reported: true, count: 0 }),
  '/api/chat/reactions': () => ({ reactions: [] }),
  '/api/chat/pins': () => ({ pins: [] }),
  '/api/suggestions': () => ({ suggestions: [], generated_at: 0, stale: false }),
  '/api/guide/pending': () => ({ guides: [] }),
  '/api/notifications': () => ({ notifications: [] }),
  '/api/approvals': empty,
  '/api/ask-question/pending': empty,
  '/api/crons': () => ({ jobs: [] }),
  '/api/members': () => ({ members: [sampleBot] }),
  '/api/workflows/runs': () => ({ runs: [] }),
  '/api/artifacts/session-docs': () => ({ docs: [] }),
  // Option 4 test copy (2026-12-23): the reads the normal page makes once Edit
  // layout closes, each with the smallest shape its reader accepts.
  '/api/config/schema': () => ({ entries: [] }),
  '/api/spawn/adaptive': () => ({ adaptive: {} }),
  '/api/apps': empty,
  '/api/apps/registry': () => ({ apps: [], serverPlatform: { os: 'darwin', arch: 'arm64' } }),
  // Checkpoint 97: one starred sample bot, so the Bots header (folds with ›) shows.
  '/v1/crew/owner/bots': () => ({ members: [sampleBot] }),
  '/api/agents/resolved-model': () => ({ model: 'auto', agent: 'kirocrew', kiro_agent: 'kirocrew', pinned: false, reasoning_effort: '', effort_pinned: false }),
  '/api/agents/catalog': () => ({ agents: [], default_agent: 'kirocrew' }),
  '/api/kas-login': () => ({ authenticated: true, provider: 'BuilderId', identity: 'builder_id', transport: 'loopback', expires_at: '2099-01-01T00:00:00Z', expired: false, has_refresh_token: true, refresh_rejected: false, usable: true }),
}

/** Routes with a path parameter, tried in order after the exact ones. */
const PATTERN_ROUTES: Array<[RegExp, Answer]> = [
  [/^\/api\/chat\/slots\/([^/]+)$/, (_q, m) => emptySlotDetail(decodeURIComponent(m[1]))],
  [/^\/api\/chat\/slots\/[^/]+\/selection-capabilities$/, () => ({ known: false })],
  [/^\/api\/chat\/slots\/[^/]+\/environment$/, () => ({ profile: null, profiles: [] })],
]

export function sampleResponse(path: string, query: URLSearchParams): unknown {
  const exact = ROUTES[path]
  if (exact) return exact(query, [path] as unknown as RegExpMatchArray)
  for (const [re, answer] of PATTERN_ROUTES) {
    const m = path.match(re)
    if (m) return answer(query, m)
  }
  return undefined
}

/** The body a write gets back. `undefined` answers an empty `{}` success. */
export function sampleWriteResponse(method: string, path: string): unknown {
  if (method === 'POST' && path === '/api/chat/slots') { sessions(); return newDemoSlot('New chat') }
  return undefined
}
