// #1376 — Bilder auf Eingaenge legen und einen Key damit pruefen, einmal
// im Browser bedient.
//
// Voraussetzung: `npm run dev:renderer` laeuft (Vorgabe :4181, sonst CP_URL).
//   node scripts/switching/eingangsbild-pruefen.mjs
// Bilder landen in CP_UI_SHOTS (Vorgabe /tmp/cp-eingangsbild).
//
// Ablauf: ein Greenscreen-Bild (gruen mit rotem Rechteck in der Mitte) auf
// Eingang 2, ein blauer Hintergrund auf Eingang 1, ein kurzes Video auf
// Eingang 3. Im Pult liegt Eingang 2 als Chroma-Key ueber Eingang 1. Am
// Ergebnisbild muss dann am Rand Blau und in der Mitte Rot stehen.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { erststartOverlayWeg } from '../lib/erststartOverlay.mjs'

const URL = process.env.CP_URL || 'http://localhost:4181/'
const OUT = process.env.CP_UI_SHOTS || '/tmp/cp-eingangsbild'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  args: ['--no-sandbox'],
  ...(process.env.CP_CHROME ? { executablePath: process.env.CP_CHROME } : {}),
})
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
const ok = (bed, text) => {
  console.log(`${bed ? 'OK  ' : 'FAIL'} ${text}`)
  if (!bed) process.exitCode = 1
}

/** Ein Bild im Browser malen und als Bytes holen. */
const bild = (art) =>
  page.evaluate(async (art) => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 360
    const g = c.getContext('2d')
    if (art === 'green') {
      g.fillStyle = 'rgb(40,180,60)'
      g.fillRect(0, 0, 640, 360)
      g.fillStyle = 'rgb(220,40,40)'
      g.fillRect(220, 110, 200, 140)
    } else {
      g.fillStyle = 'rgb(30,60,200)'
      g.fillRect(0, 0, 640, 360)
    }
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95))
    return Array.from(new Uint8Array(await b.arrayBuffer()))
  }, art)

/** Ein kurzes WebM aufnehmen (gelbe Flaeche). */
const video = () =>
  page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const g = c.getContext('2d')
    const rec = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' })
    const teile = []
    rec.ondataavailable = (e) => teile.push(e.data)
    const fertig = new Promise((r) => (rec.onstop = r))
    rec.start()
    const t0 = performance.now()
    await new Promise((r) => {
      const malen = () => {
        g.fillStyle = 'rgb(230,200,20)'
        g.fillRect(0, 0, 320, 180)
        if (performance.now() - t0 < 2500) requestAnimationFrame(malen)
        else r()
      }
      malen()
    })
    rec.stop()
    await fertig
    return Array.from(new Uint8Array(await new Blob(teile, { type: 'video/webm' }).arrayBuffer()))
  })

const zustand = () =>
  page.evaluate(async () => {
    const { useProjectStore } = await import('/src/renderer/store/projectStore.ts')
    const p = useProjectStore.getState().project
    return { switching: p.equipment.find((e) => e.id === 'atem')?.switching, fotos: (p.fotos ?? []).length }
  })

/** RGB am Ergebnisbild, Einheitskoordinaten. */
const pixel = (x, y) =>
  page.evaluate(
    ([x, y]) => {
      const c = document.querySelector('[data-testid="ergebnisbild"]')
      const d = c.getContext('2d').getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data
      return [d[0], d[1], d[2]]
    },
    [x, y],
  )

await page.goto(URL, { waitUntil: 'domcontentloaded' })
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
await page.waitForTimeout(800)

const iv = page.getByTestId('innenansicht')
ok(await iv.getByTestId('in-laden-1').isVisible(), 'Eingang 1 zeigt „Bild…“')
await iv.getByTestId('in-laden-1-datei').setInputFiles({ name: 'Hintergrund.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await bild('blue')) })
await page.waitForTimeout(500)

// Drag & Drop auf den Knoten von Eingang 2.
const dt = await page.evaluateHandle((arr) => {
  const d = new DataTransfer()
  d.items.add(new File([new Uint8Array(arr)], 'Greenscreen.jpg', { type: 'image/jpeg' }))
  return d
}, await bild('green'))
const ablage = iv.getByTestId('in-ablage-2')
await ablage.dispatchEvent('dragover', { dataTransfer: dt })
await ablage.dispatchEvent('drop', { dataTransfer: dt })
await page.waitForTimeout(600)

await iv.getByTestId('in-laden-3-datei').setInputFiles({ name: 'Clip.webm', mimeType: 'video/webm', buffer: Buffer.from(await video()) })
await page.waitForTimeout(1500)

let z = await zustand()
ok(!!z.switching?.inputSources?.['in:1']?.fotoId, 'Eingang 1 traegt das geladene Bild')
ok(!!z.switching?.inputSources?.['in:2']?.fotoId, 'Drag & Drop auf Eingang 2 legt das Bild')
ok(!!z.switching?.inputSources?.['in:3']?.fotoId, 'Aus dem Video auf Eingang 3 wird ein Standbild')
ok(z.fotos === 3, `drei Fotos im Projekt (${z.fotos})`)
ok((await iv.locator('[data-block="in:2"] [data-testid="standbild-vorschau"]').count()) === 1, 'Vorschau im Eingangsknoten')
const knoten = await iv.locator('[data-block="in:2"]').boundingBox()
const kreuz = await iv.getByTestId('in-leeren-2').boundingBox()
ok(!!kreuz && kreuz.x + kreuz.width <= knoten.x + knoten.width + 0.5, '× liegt im Eingangsknoten')
await page.evaluate(async () => {
  const n = document.querySelector('[data-testid="innenansicht"] .react-flow__viewport')
  if (n) n.style.transform = 'translate(20px, 20px) scale(2.5)'
})
await page.waitForTimeout(200)
await page.screenshot({ path: join(OUT, 'eingang-nah.png'), clip: { x: 260, y: 90, width: 700, height: 300 } })
await page.screenshot({ path: join(OUT, 'aufbau.png') })

// Pult: Eingang 1 auf PGM, Eingang 2 als Chroma-Key.
await iv.getByTestId('innenansicht-pult').click()
await page.waitForTimeout(400)
await iv.getByTestId('pult-me:1-pgm-in:1').click()
await iv.getByTestId('pult-me:1/key:1-fill').selectOption('in:2')
await iv.getByTestId('pult-me:1/key:1-typ').selectOption('chroma')
await iv.getByTestId('pult-me:1/key:1').click()
await page.waitForTimeout(800)
const rand = await pixel(0.05, 0.05)
const mitte = await pixel(0.5, 0.5)
ok(rand[2] > 150 && rand[1] < 120, `Chroma: am Rand steht der blaue Hintergrund (${rand})`)
ok(mitte[0] > 150 && mitte[1] < 100, `Chroma: in der Mitte bleibt das rote Motiv (${mitte})`)
await page.screenshot({ path: join(OUT, 'pult-chroma.png') })

// Luma mit Selbst-Key: Gruen (Y ≈ 0,55) bleibt bei Clip 0,1 stehen, also am Rand gruen.
await iv.getByTestId('pult-me:1/key:1-typ').selectOption('luma')
await page.waitForTimeout(500)
const luma = await pixel(0.05, 0.05)
ok(luma[1] > 120 && luma[2] < 120, `Luma (Clip 0,1): das Gruen deckt (${luma})`)
// Clip hoch: das Gruen faellt weg, Blau kommt durch.
await iv.getByTestId('pult-me:1/key:1-clip').fill('0.9')
await page.waitForTimeout(500)
const hoch = await pixel(0.05, 0.05)
ok(hoch[2] > 150, `Luma (Clip 0,9): der Hintergrund kommt durch (${hoch})`)
await page.screenshot({ path: join(OUT, 'pult-luma.png') })

// Zurueck zum Pruefbild.
await iv.getByTestId('innenansicht-aufbau').click()
await page.waitForTimeout(400)
await iv.getByTestId('in-leeren-3').click()
await page.waitForTimeout(300)
z = await zustand()
ok(!z.switching?.inputSources?.['in:3'] && z.fotos === 2, '× nimmt das Bild weg und raeumt das Foto auf')

ok(fehler.length === 0, `keine Fehler in der Konsole${fehler.length ? ': ' + fehler.slice(0, 3).join(' | ') : ''}`)
await browser.close()
