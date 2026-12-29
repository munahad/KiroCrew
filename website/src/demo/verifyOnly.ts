// Prototype sample data (checkpoint 113, for testers who clone
// feat/rail-variations): on the Vite dev server only, every gateway call in
// the page is answered from sampleData.ts, so the prototype opens with no
// sign-in and no Kiro Crew gateway. It holds no real account, token or
// secret. A production build (`vite build`) leaves it out: import.meta.env.DEV
// is false there. Set VITE_REAL_BACKEND=1 to run the dev server against a
// real gateway instead. ?option1, ?option4 or ?option5 open Edit layout on
// that option once the shell has drawn.
import { installDemoBackend } from './demoBackend'

const on = import.meta.env.DEV && import.meta.env.VITE_REAL_BACKEND !== '1'
if (on) installDemoBackend()
const url = new URL(window.location.href)
const opt = url.searchParams.has('option5') ? 'quiet' : url.searchParams.has('option4') ? 'toolbar' : url.searchParams.has('option1') ? 'drag' : null
if (on && opt) {
  localStorage.setItem('mc-layout-edit-option', opt)
  url.searchParams.delete('option4')
  url.searchParams.delete('option5')
  url.searchParams.delete('option1')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  let tries = 0
  const open = () => {
    if (document.querySelector('[data-testid="layout-toolbar"], [data-testid="drag-only-bar"]') || tries++ > 20) return
    window.dispatchEvent(new Event('mc:open-rail-customize'))
    window.setTimeout(open, 700)
  }
  window.setTimeout(open, 1500)
}
