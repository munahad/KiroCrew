/**
 * The demo build's in-page gateway (`npm run build:demo`, see DEMO_BUILD in
 * vite.config.ts).
 *
 * Installed by ./installDemo.ts right after the base-path shims, before any
 * application module runs. It replaces the four ways the page can reach a
 * server:
 *
 *  - `fetch`: a same-origin `/api/...` or `/apps/.../api/...` call is answered
 *    here from ./sampleData.ts. Any other same-origin request (the bundle's own
 *    scripts, styles, fonts, images) goes to the static host as usual. A
 *    request to any other origin is refused, so the demo never calls a real
 *    endpoint.
 *  - `WebSocket`: the dashboard socket (`/api/ws`) opens and stays silent, so
 *    the shell shows as connected; every other socket never opens.
 *  - `EventSource`: never opens and never errors.
 *  - `navigator.sendBeacon` and `XMLHttpRequest` writes: dropped.
 *
 * Writes (`POST`, `PUT`, `PATCH`, `DELETE`) are answered with an empty success
 * and kept nowhere: layout and other preferences already live in
 * localStorage, which is the only place the demo stores anything.
 */
import { BASE_PATH } from '../lib/basePath'
import { sampleResponse, sampleWriteResponse } from './sampleData'

type Globals = Window & typeof globalThis

const JSON_HEADERS = { 'Content-Type': 'application/json' }

/** The app route of a same-origin URL, or `null` for another origin. */
function sameOriginPath(raw: string, win: Globals): string | null {
  let url: URL
  try {
    url = new URL(raw, win.location.href)
  } catch {
    return null
  }
  if (url.origin !== win.location.origin) return null
  const p = url.pathname
  if (BASE_PATH && (p === BASE_PATH || p.startsWith(`${BASE_PATH}/`))) return p.slice(BASE_PATH.length) || '/'
  return p
}

function isApiPath(path: string): boolean {
  // /v1/crew/ too (option 4 test copy): left out, it reached the dev server's
  // proxy and from there a real Crew server.
  return path === '/api' || path.startsWith('/api/') || path.startsWith('/v1/crew/') || /^\/apps\/[^/]+\/(api|ui)\//.test(path)
}

function requestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase()
  if (typeof Request !== 'undefined' && input instanceof Request) return input.method.toUpperCase()
  return 'GET'
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

/** API reads the demo had no sample answer for, and every write it swallowed (`window.__kcDemoMisses`). */
const demoMisses = new Set<string>()

/** Answer one API call from the sample data. */
export function demoApiResponse(method: string, path: string, search: string): Response {
  if (method !== 'GET' && method !== 'HEAD') {
    demoMisses.add(`${method} ${path}`)
    const written = sampleWriteResponse(method, path)
    return new Response(JSON.stringify(written ?? {}), { status: 200, headers: JSON_HEADERS })
  }
  const body = sampleResponse(path, new URLSearchParams(search))
  if (body === undefined) {
    // Kept in memory for whoever checks the demo from the console.
    demoMisses.add(path)
    return new Response(JSON.stringify({ detail: 'Not in this demo' }), { status: 404, headers: JSON_HEADERS })
  }
  return new Response(JSON.stringify(body), { status: 200, headers: JSON_HEADERS })
}

function installFetch(g: Globals): void {
  const realFetch = g.fetch.bind(g)
  g.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = requestUrl(input)
    const path = sameOriginPath(raw, g)
    if (path === null) {
      return Promise.reject(new TypeError('Not in this demo: the demo makes no outside calls'))
    }
    if (isApiPath(path)) {
      const search = new URL(raw, g.location.href).search
      return Promise.resolve(demoApiResponse(requestMethod(input, init), path, search))
    }
    return realFetch(input, init)
  }
}

/** A socket that never dials. The dashboard socket reports open; others stay closed. */
function makeFakeSocketClass(g: Globals): typeof WebSocket {
  const CONNECTING = 0
  const OPEN = 1
  const CLOSED = 3
  class DemoSocket extends EventTarget {
    static readonly CONNECTING = CONNECTING
    static readonly OPEN = OPEN
    static readonly CLOSING = 2
    static readonly CLOSED = CLOSED
    readonly CONNECTING = CONNECTING
    readonly OPEN = OPEN
    readonly CLOSING = 2
    readonly CLOSED = CLOSED
    readyState = CONNECTING
    readonly url: string
    protocol = ''
    extensions = ''
    bufferedAmount = 0
    binaryType: BinaryType = 'blob'
    onopen: ((e: Event) => void) | null = null
    onclose: ((e: Event) => void) | null = null
    onerror: ((e: Event) => void) | null = null
    onmessage: ((e: MessageEvent) => void) | null = null
    constructor(url: string | URL) {
      super()
      this.url = String(url)
      const path = sameOriginPath(this.url.replace(/^ws/, 'http'), g)
      if (path === '/api/ws') {
        setTimeout(() => {
          if (this.readyState !== CONNECTING) return
          this.readyState = OPEN
          const ev = new Event('open')
          this.onopen?.(ev)
          this.dispatchEvent(ev)
        }, 0)
      }
      // Any other socket (terminal, speech-to-text) stays CONNECTING forever:
      // no error, no close, so nothing retries in a loop.
    }
    send(): void { /* the demo has no server to hear it */ }
    close(): void {
      if (this.readyState === CLOSED) return
      this.readyState = CLOSED
      const ev = new Event('close')
      this.onclose?.(ev)
      this.dispatchEvent(ev)
    }
  }
  return DemoSocket as unknown as typeof WebSocket
}

function makeFakeEventSourceClass(): typeof EventSource {
  class DemoEventSource extends EventTarget {
    static readonly CONNECTING = 0
    static readonly OPEN = 1
    static readonly CLOSED = 2
    readonly CONNECTING = 0
    readonly OPEN = 1
    readonly CLOSED = 2
    readyState = 0
    readonly url: string
    readonly withCredentials = false
    onopen: ((e: Event) => void) | null = null
    onerror: ((e: Event) => void) | null = null
    onmessage: ((e: MessageEvent) => void) | null = null
    constructor(url: string | URL) {
      super()
      this.url = String(url)
    }
    close(): void { this.readyState = 2 }
  }
  return DemoEventSource as unknown as typeof EventSource
}

/** Seed the flags a returning user would have, so no first-run screen shows. */
function seedFirstRunFlags(g: Globals): void {
  try {
    const ls = g.localStorage
    if (ls.getItem('mc-onboarded') === null) ls.setItem('mc-onboarded', '1')
    if (ls.getItem('kirocrew:kiro-setup-complete') === null) ls.setItem('kirocrew:kiro-setup-complete', '1')
  } catch { /* storage blocked: the demo still runs, it just cannot remember */ }
}

export function installDemoBackend(win: Window = window): void {
  const g = win as Globals
  seedFirstRunFlags(g)
  Object.defineProperty(g, '__kcDemoMisses', { configurable: true, get: () => [...demoMisses].sort() })
  installFetch(g)
  g.WebSocket = makeFakeSocketClass(g)
  g.EventSource = makeFakeEventSourceClass()
  if (g.navigator && typeof g.navigator.sendBeacon === 'function') {
    g.navigator.sendBeacon = () => true
  }
  if (typeof g.XMLHttpRequest === 'function') {
    // shortcut: XHR is not used by the dashboard today; a send is dropped
    // rather than answered. Answer it from sampleData if a page starts using it.
    g.XMLHttpRequest.prototype.send = function send() { /* no server in the demo */ }
  }
}
