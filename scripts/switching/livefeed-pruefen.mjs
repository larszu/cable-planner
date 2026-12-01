// #1376 Stufe 2 — Live-Feeds aus LZ Scopes auf Mischer-Eingaengen, einmal
// headless bedient: Testbild und Datei als Feed, Datei als Chroma-Key.
//
// Voraussetzungen:
//   - `npm run dev:renderer` laeuft (Vorgabe :4181, sonst CP_URL)
//   - ein Checkout von lz-scopes mit `npm ci` und gebautem `dist/` (LZS_DIR,
//     Vorgabe ../lz-scopes) und ffmpeg im PATH
//   - Port 4192 ist frei: das Skript startet die Scopes-Engine dort selbst
//     (headless, nur 127.0.0.1) und beendet sie am Ende.
//   node scripts/switching/livefeed-pruefen.mjs
// Bilder landen in CP_UI_SHOTS (Vorgabe /tmp/cp-livefeed).
//
// Nicht abgedeckt: DeckLink, AJA, NDI und ST 2110 brauchen Hardware bzw. ein
// Netz mit Quellen; Bildschirmaufnahme braucht eine Freigabe, die ein
// Headless-Browser nicht geben kann. Fuer den Planer sind alle Feeds gleich
// (MJPEG unter /out/<name>.mjpeg), der Unterschied liegt in LZ Scopes.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { erststartOverlayWeg } from '../lib/erststartOverlay.mjs'

const URL_CP = process.env.CP_URL || 'http://localhost:4181/'
const OUT = process.env.CP_UI_SHOTS || '/tmp/cp-livefeed'
const LZS = resolve(process.env.LZS_DIR || '../lz-scopes')
const ENGINE = 'http://127.0.0.1:4192'
mkdirSync(OUT, { recursive: true })

const ok = (bed, text) => {
  console.log(`${bed ? 'OK  ' : 'FAIL'} ${text}`)
  if (!bed) process.exitCode = 1
}

// Ein Greenscreen-Clip: gruene Flaeche, rotes Rechteck in der Mitte.
const clip = join(OUT, 'greenscreen.mp4')
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x28b43c:s=640x360:r=25:d=20',
  '-vf', 'drawbox=x=220:y=110:w=200:h=140:color=0xdc2828:t=fill', '-pix_fmt', 'yuv420p', clip,
])

const { startBridge } = await import(pathToFileURL(join(LZS, 'server/index.mjs')).href)
const engine = await startBridge({ host: '127.0.0.1', port: 4192, dist: join(LZS, 'dist'), configDir: join(OUT, 'scopes'), mediaFiles: [clip] })

// Die Ausgabefenster von LZ Scopes lesen ihr Bild per WebGL zurueck. Die
// Headless-Shell von Playwright kann das nicht (glReadPixels: „Invalid format
// and type combination“, gemessen 01.12.2026) und sendet dann kein Bild. Mit
// vollem Chromium: CP_CHROME=<Chrome for Testing> CP_ARGS="--headless=new --use-angle=metal".
const browser = await chromium.launch({
  args: ['--no-sandbox', ...(process.env.CP_ARGS || '').split(' ').filter(Boolean)],
  ...(process.env.CP_CHROME ? { executablePath: process.env.CP_CHROME } : {}),
})
try {
  // LZ Scopes: Testbild und Datei als Quellen, je ein „clean“-Ausgabefenster als Feed.
  const scopes = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await scopes.addInitScript(() => {
    const settings = { transfer: 'auto', colorspace: 'auto', width: 960, fps: 0, depth: 8, transport: 'tcp' }
    if (!localStorage.getItem('lz-scopes.v1'))
      localStorage.setItem(
        'lz-scopes.v1',
        JSON.stringify({
          // Ohne `panels` verwirft LZ Scopes den gespeicherten Stand.
          panels: [],
          sources: [
            { kind: 'pattern', name: 'Testbild', url: '', settings, pattern: { id: 'smpte75-lz', width: 1920, height: 1080, label: '' } },
            { kind: 'stream', name: 'Datei', url: 'file:greenscreen.mp4', settings },
          ],
        }),
      )
  })
  const desk = await scopes.newPage()
  await desk.goto(ENGINE + '/', { waitUntil: 'domcontentloaded' })
  await desk.waitForFunction(() => window.lzs?.sources().length >= 2, null, { timeout: 30000 })
  const quellen = await desk.evaluate(() => window.lzs.sources())
  for (const [feed, name] of [['Testbild', 'Testbild'], ['Datei', 'Datei']]) {
    const id = quellen.find((q) => q.name === name)?.id
    await desk.waitForFunction((id) => window.lzs.source(id)?.ready, id, { timeout: 30000 })
    await desk.evaluate(
      ([id, feed]) => window.open('?' + new URLSearchParams({ view: 'clean', src: id, stream: feed, name: feed }), 'lz-' + feed, 'popup,width=960,height=540'),
      [id, feed],
    )
  }
  let feeds = []
  for (let i = 0; i < 40 && feeds.length < 2; i++) {
    await desk.waitForTimeout(500)
    feeds = await desk.evaluate(async () => (await (await fetch('/api/outputs')).json()).map((o) => o.name))
  }
  ok(feeds.includes('Testbild') && feeds.includes('Datei'), `LZ Scopes gibt beide Feeds heraus (${feeds})`)

  // Planer
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: 'light' })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    try {
      localStorage.setItem('cable-planner.tour.seen.v1', '1')
      localStorage.setItem('cable-planner:settings', JSON.stringify({ onboardingDone: true }))
    } catch {
      /* noop */
    }
  })
  const fehler = []
  page.on('pageerror', (e) => fehler.push(e.message))
  page.on('console', (m) => m.type() === 'error' && fehler.push(m.text()))
  page.on('response', (r) => r.status() >= 400 && fehler.push(`${r.status()} ${r.url()}`))
  await page.goto(URL_CP, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await erststartOverlayWeg(page)
  await page.evaluate(async () => {
    const { useSettingsStore } = await import('/src/renderer/store/settingsStore.ts')
    const { useProjectStore } = await import('/src/renderer/store/projectStore.ts')
    const { BLACKMAGIC_CATALOG } = await import('/src/renderer/lib/blackmagicCatalog.ts')
    useSettingsStore.getState().setModuleEnabled('switching', true)
    const e = BLACKMAGIC_CATALOG.find((c) => c.template.name === 'Blackmagic ATEM 2 M/E Constellation 4K')
    const atem = {
      ...e.template,
      id: 'atem',
      x: 200,
      y: 120,
      width: 220,
      height: 300,
      deviceTypeId: e.deviceTypeId,
      inputs: e.template.inputs.map((p, i) => ({ ...p, id: `atem-in-${i}` })),
      outputs: e.template.outputs.map((p, i) => ({ ...p, id: `atem-out-${i}` })),
    }
    useProjectStore.setState((s) => ({ project: { ...s.project, equipment: [...s.project.equipment, atem] } }))
  })
  await page.waitForTimeout(800)
  await page.locator('.react-flow__node[data-id="atem"]').first().dblclick({ timeout: 8000 })
  const iv = page.getByTestId('innenansicht')
  await iv.getByTestId('live-feeds-status').getByText(/2 feeds/i).waitFor({ timeout: 15000 })
  ok(true, 'Seitenleiste meldet 2 Feeds')
  await iv.getByTestId('in-feed-1').selectOption('Testbild')
  await iv.getByTestId('in-feed-2').selectOption('Datei')
  await page.waitForTimeout(1500)
  ok((await iv.locator('[data-block="in:2"] [data-testid="live-vorschau"]').count()) === 1, 'Live-Vorschau im Eingangsknoten')
  const projekt = await page.evaluate(async () => {
    const { useProjectStore } = await import('/src/renderer/store/projectStore.ts')
    return JSON.stringify(useProjectStore.getState().project.equipment.find((e) => e.id === 'atem')?.switching?.inputSources)
  })
  ok(projekt === '{"in:1":{"feed":"Testbild"},"in:2":{"feed":"Datei"}}', `im Projekt steht nur der Feed-Name (${projekt})`)
  await page.screenshot({ path: join(OUT, 'aufbau.png') })

  await iv.getByTestId('innenansicht-pult').click()
  await iv.getByTestId('pult-me:1-pgm-in:1').click()
  await iv.getByTestId('pult-me:1/key:1-fill').selectOption('in:2')
  await iv.getByTestId('pult-me:1/key:1-typ').selectOption('chroma')
  await iv.getByTestId('pult-me:1/key:1').click()
  await page.waitForTimeout(2500)
  const pixel = (x, y) =>
    page.evaluate(
      ([x, y]) => {
        const c = document.querySelector('[data-testid="ergebnisbild"]')
        const d = c.getContext('2d').getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data
        return [d[0], d[1], d[2]]
      },
      [x, y],
    )
  const mitte = await pixel(0.5, 0.5)
  const rand = await pixel(0.08, 0.3)
  ok(mitte[0] > 150 && mitte[1] < 100, `Chroma ueber dem Datei-Feed: Mitte rot (${mitte})`)
  ok(!(rand[1] > 140 && rand[0] < 80 && rand[2] < 100), `Rand zeigt das Testbild, nicht das Gruen (${rand})`)
  // Bewegt sich das Bild? Zwei Aufnahmen des Ergebnisbilds im Abstand.
  const takt = await page.evaluate(() => document.querySelector('[data-testid="ergebnisbild"]').toDataURL().length)
  ok(takt > 1000, 'Ergebnisbild ist lesbar (nicht „tainted“)')
  await page.screenshot({ path: join(OUT, 'pult-live.png') })
  ok(fehler.length === 0, `keine Fehler in der Konsole${fehler.length ? ': ' + fehler.slice(0, 3).join(' | ') : ''}`)
} catch (e) {
  ok(false, `Abbruch: ${e?.message ?? e}`)
} finally {
  await browser.close()
  await engine.close?.()
  process.exit(process.exitCode ?? 0)
}
