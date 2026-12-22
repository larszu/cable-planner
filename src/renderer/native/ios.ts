/**
 * iPhone and iPad app (Capacitor, `ios/`): the set-up around the unchanged web
 * app. See docs/ios.md.
 *
 * ── WHY THIS DOES NOT RUN IN THE BROWSER BUILD ──────────────────────────
 *
 * The browser build and the desktop app must not change because of the phone.
 * So `prepareNative()` does nothing unless the app runs inside the native
 * shell (`window.Capacitor.isNativePlatform()`), and everything that touches
 * the look hangs under `html.cp-ios` in `mobile.css`.
 *
 * It runs BEFORE the first render (src/renderer/main.tsx) on purpose: set
 * `viewport-fit=cover` after the first frame and the whole surface visibly
 * jumps once.
 *
 * ── WHAT IT DOES ────────────────────────────────────────────────────────
 *
 *  1. `html.cp-ios` and `data-idiom="phone" | "pad"`, so mobile.css can take
 *     hold and the app can tell a phone from a tablet.
 *  2. `viewport-fit=cover`, so the app reaches under the Dynamic Island and
 *     over the home indicator; mobile.css gives the margins back with
 *     `env(safe-area-*)`.
 *  3. `user-scalable=no`. The plan has its own zoom (#444, `mobil:check`):
 *     a pinch in the middle of the plan used to magnify the PAGE, which left
 *     the header skewed and the plan impossible to hit. index.css already
 *     holds `touch-action: none` on `.react-flow__renderer` for that; this is
 *     the other half, and in WKWebView the meta tag is actually obeyed.
 *  4. On the phone the side panels start collapsed, so the plan gets the
 *     width — same rule the mobile guard measures in the browser.
 */
import './mobile.css'
import { istNativeHuelle } from '../lib/downloadBlob'

export { istNativeHuelle }

/** Phone or tablet? Measured on the short edge, not on a model name. */
const idiom = (): 'phone' | 'pad' => {
  const kurz = Math.min(window.screen.width, window.screen.height)
  // iPhone 16 Pro Max: 440 pt short edge; iPad mini: 744 pt. 600 separates
  // them cleanly and stays right when Apple makes the phones bigger again.
  return kurz >= 600 ? 'pad' : 'phone'
}

/** Can this WebView do the rack 3D view? Goes into the Xcode/simulator log. */
const hasWebGL2 = (): boolean => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/**
 * Set the app up for the native shell. A no-op in the browser and in Electron.
 * Returns whether it did anything.
 */
export const prepareNative = (): boolean => {
  if (!istNativeHuelle()) return false
  const html = document.documentElement
  html.classList.add('cp-native', 'cp-ios')
  html.dataset.idiom = idiom()
  document
    .querySelector('meta[name=viewport]')
    ?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no')
  console.info(
    `[cp-ios] ${html.dataset.idiom} · ${window.screen.width}x${window.screen.height} · dpr ${window.devicePixelRatio} · WebGL2 ${hasWebGL2() ? 'ja' : 'nein'}`,
  )
  return true
}
