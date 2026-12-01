/**
 * #1423 — Groessen-Griffe an Geraet und Rahmen bei 50 %, 100 % und 200 %
 * Zoom einmal echt bedienen (Maus, nicht Store): Griffmass auf dem
 * Bildschirm, Ziehen an Ecke und Kante, Shift proportional, ein Undo-Schritt.
 *
 * Voraussetzung: ein laufender `dev:renderer`, CP_URL zeigt darauf
 * (Port 4181 gehoert dem Eigentuemer — eigene Instanz z. B. auf 4189).
 * Lauf: CP_URL=http://localhost:4189/ node scripts/groessen-griffe-check.mjs
 * Screenshots: CP_UI_SHOTS (Default /tmp/cp-griffe-shots).
 */
import { chromium } from 'playwright-core'
import { erststartOverlayWeg } from './lib/erststartOverlay.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const URL = process.env.CP_URL || 'http://localhost:4181/'
const OUT = process.env.CP_UI_SHOTS || '/tmp/cp-griffe-shots'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  args: ['--no-sandbox', '--force-prefers-color-scheme=light'],
  ...(process.env.CP_CHROME ? { executablePath: process.env.CP_CHROME } : {}),
})
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage()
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

let rot = 0
const pruefe = (ok, text) => {
  console.log(`${ok ? '  ok ' : '  ROT'} ${text}`)
  if (!ok) rot++
}

await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3000)
await erststartOverlayWeg(page, { lautScheitern: false })
const demo = page.getByText(/Beispielprojekt laden|Load demo|example project/i)
if (await demo.count()) await demo.first().click().catch(() => {})
await page.waitForTimeout(1500)

const zoom = () =>
  page.$eval('.react-flow__viewport', (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)
const box = (sel) => page.$eval(sel, (el) => {
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})

/** Zoom ueber Strg+Mausrad (d3-zoom: Faktor 2^(-dy * 0,02)) um den Punkt. */
const zoomeAuf = async (ziel, x, y) => {
  for (let i = 0; i < 4; i++) {
    const z = await zoom()
    if (Math.abs(z - ziel) < 0.005) return
    await page.mouse.move(x, y)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -50 * Math.log2(ziel / z))
    await page.keyboard.up('Control')
    await page.waitForTimeout(250)
  }
}

const ziehe = async (sel, dx, dy, shift = false) => {
  const g = await box(sel)
  const x = g.x + g.w / 2
  const y = g.y + g.h / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  if (shift) await page.keyboard.down('Shift')
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10)
  await page.mouse.up()
  if (shift) await page.keyboard.up('Shift')
  await page.waitForTimeout(300)
}

const knoten = async (art) => {
  const id = await page.$eval(`.react-flow__node-${art}`, (el) => el.getAttribute('data-id'))
  return `.react-flow__node-${art}[data-id="${id}"]`
}

for (const [art, name] of [
  ['equipment', 'geraet'],
  ['location', 'rahmen'],
]) {
  if (art === 'location' && !(await page.$('.react-flow__node-location'))) {
    // Das Beispielprojekt hat keinen Rahmen: ohne Auswahl einen anlegen.
    await zoomeAuf(1, 800, 500)
    await page.locator('button', { hasText: /^\s*(Frame|Rahmen)\s*$/ }).first().click()
    await page.waitForTimeout(500)
  }
  if (!(await page.$(`.react-flow__node-${art}`))) {
    pruefe(false, `${name}: kein Knoten im Beispielprojekt`)
    continue
  }
  const sel = await knoten(art)
  for (const ziel of [0.5, 1, 2]) {
    const k0 = await box(sel)
    // Um die linke obere Ecke zoomen: sie bleibt stehen, die linke Kante
    // also im Bild (bei 200 % lag sie sonst unter der Bibliothek).
    // Rahmen: um einen Punkt am unteren linken Innenrand, dort wird er
    // auch angeklickt (innen liegt das umrahmte Geraet obenauf).
    const punkt =
      art === 'location'
        ? { x: Math.max(k0.x + 10, 300), y: Math.min(k0.y + k0.h - 10, 900) }
        : { x: k0.x + 2, y: k0.y + 2 }
    await zoomeAuf(ziel, punkt.x, punkt.y)
    const k = await box(sel)
    if (art === 'location') await page.mouse.click(punkt.x, punkt.y)
    else await page.mouse.click(k.x + Math.min(30, k.w / 3), k.y + 6)
    await page.waitForTimeout(200)
    const z = await zoom()
    const ecke = `${sel} [data-griff="bottom-right"]`
    await page.screenshot({ path: join(OUT, `${name}-${Math.round(ziel * 100)}-ausgewaehlt.png`) })
    if (!(await page.$(ecke))) {
      pruefe(false, `${name} @${Math.round(z * 100)} %: nach dem Klick keine Griffe (nicht ausgewaehlt)`)
      continue
    }
    const g = await box(ecke)
    pruefe(g.w <= 18.5 && g.w >= 8, `${name} @${Math.round(z * 100)} %: Eckgriff ${g.w.toFixed(1)} px auf dem Bildschirm`)

    const vor = await box(sel)
    await ziehe(ecke, 66, 44)
    const nach = await box(sel)
    pruefe(nach.w > vor.w + 20 && nach.h > vor.h + 10, `${name} @${Math.round(z * 100)} %: Ecke zieht ${vor.w.toFixed(0)}x${vor.h.toFixed(0)} -> ${nach.w.toFixed(0)}x${nach.h.toFixed(0)}`)
    await page.screenshot({ path: join(OUT, `${name}-${Math.round(ziel * 100)}-gezogen.png`) })

    // Linke Kante: rechte Kante bleibt stehen. Am Geraet oben im Kopf greifen
    // — darunter sitzen die Buchsen, und die gewinnen absichtlich.
    const kante = await box(`${sel} [data-griff="left"]`)
    const vorL = await box(sel)
    await page.mouse.move(kante.x + kante.w / 2, kante.y + 6)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(kante.x + kante.w / 2 - 4 * i, kante.y + 6)
    await page.mouse.up()
    await page.waitForTimeout(300)
    const nachL = await box(sel)
    pruefe(
      nachL.w > vorL.w + 10 && Math.abs(nachL.x + nachL.w - (vorL.x + vorL.w)) < 2,
      `${name} @${Math.round(z * 100)} %: linke Kante waechst nach links, rechte bleibt (${(nachL.x + nachL.w - vorL.x - vorL.w).toFixed(1)} px)`,
    )

    // Ein Undo-Schritt je Zug.
    await page.keyboard.press('Control+z')
    await page.waitForTimeout(300)
    const zurueck = await box(sel)
    // Beim Rahmen weicht die angezeigte Lage nach dem Auswahl-Klick um bis zu
    // ein Raster von der gespeicherten ab (#1431, eigener Fehler); Strg+Z
    // zeigt dann die gespeicherte. Die Toleranz gilt nur dafuer.
    const lageTol = art === 'location' ? 11 * z + 1 : 2
    pruefe(Math.abs(zurueck.w - nach.w) < lageTol && Math.abs(zurueck.x - vorL.x) < lageTol, `${name} @${Math.round(z * 100)} %: Strg+Z nimmt genau den Kanten-Zug zurueck (x ${vorL.x.toFixed(0)}->${nachL.x.toFixed(0)}->${zurueck.x.toFixed(0)}, b ${nach.w.toFixed(0)}->${nachL.w.toFixed(0)}->${zurueck.w.toFixed(0)})`)

    if (ziel === 1) {
      // Strg+Z setzt die Auswahl zurueck — neu waehlen.
      const kk = await box(sel)
      if (art === 'location') await page.mouse.click(Math.max(kk.x + 10, 300), Math.min(kk.y + kk.h - 10, 900))
      else await page.mouse.click(kk.x + Math.min(30, kk.w / 3), kk.y + 6)
      await page.waitForTimeout(200)
      const vorP = await box(sel)
      await ziehe(ecke, 80, 0, true)
      const nachP = await box(sel)
      pruefe(
        Math.abs(nachP.w / nachP.h - vorP.w / vorP.h) < 0.08,
        `${name}: Shift haelt das Verhaeltnis (${(vorP.w / vorP.h).toFixed(2)} -> ${(nachP.w / nachP.h).toFixed(2)})`,
      )
      await page.screenshot({ path: join(OUT, `${name}-100-shift.png`) })
      await page.mouse.dblclick((await box(ecke)).x + 5, (await box(ecke)).y + 5)
      await page.waitForTimeout(300)
      const rueck = await box(sel)
      pruefe(rueck.w < nachP.w, `${name}: Doppelklick setzt auf Standard (${rueck.w.toFixed(0)}x${rueck.h.toFixed(0)})`)
    }
  }
  await page.keyboard.press('Escape')
}

pruefe(fehler.length === 0, `keine Seitenfehler${fehler.length ? ': ' + fehler.join(' | ') : ''}`)
await browser.close()
console.log(rot ? `${rot} rot` : 'alles gruen')
process.exit(rot ? 1 : 0)
