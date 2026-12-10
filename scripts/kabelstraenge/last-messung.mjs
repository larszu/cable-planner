/**
 * #1202 — Canvas-Last der Kabelstraenge messen.
 *
 * WARUM ES DAS GIBT (2026-12-01): Straenge werden je Stand von Kabeln und
 * Geraeten EINMAL fuer den ganzen Plan gerechnet (`lib/kabelStraenge.ts`) und
 * von jeder Kante nachgeschlagen. Rechnete das jemand je Kante, waere es
 * quadratisch — und faellt erst auf grossen Plaenen auf. Dieser Lauf vergleicht
 * Strang an/aus auf einem Plan aus Geraetepaaren mit je ADERN Kabeln.
 *
 * Gemessen: lange Aufgaben (`longtask`) beim Laden und beim Klick auf einen
 * Strang. Zwei Groessen, weil `onlyRenderVisibleElements` erst ab 150 Knoten /
 * 250 Kanten greift — der schlimmste Fall liegt knapp darunter.
 *
 * Voraussetzung: Renderer laeuft (`npx vite build && npx vite preview --port 4181`).
 * Lauf: node scripts/kabelstraenge/last-messung.mjs   (CP_URL, CP_CHROME, PAARE, ADERN)
 * BILD=<ordner> legt je Lauf ein Bildschirmfoto vor und nach dem Klick ab.
 */
import { chromium } from 'playwright-core'
import { erststartOverlayWeg } from '../lib/erststartOverlay.mjs'

const URL = process.env.CP_URL || 'http://localhost:4181/'
const ADERN = Number(process.env.ADERN || 8)
const BILD = process.env.BILD
const GROESSEN = (process.env.PAARE || '30,80').split(',').map(Number)

const port = (id, name) => ({ id, name, signalType: 'Audio', connectorType: 'XLR' })
const plan = (paare) => {
  const equipment = []
  const cables = []
  for (let p = 0; p < paare; p++) {
    const x = (p % 5) * 900
    const y = Math.floor(p / 5) * 420
    for (const [art, dx, dy] of [['sb', 0, 0], ['rack', 520, 120]]) {
      const id = `${art}${p}`
      equipment.push({
        id, name: id, category: 'audio', x: x + dx, y: y + dy,
        inputs: Array.from({ length: ADERN }, (_, i) => port(`${id}-in${i}`, `In ${i + 1}`)),
        outputs: Array.from({ length: ADERN }, (_, i) => port(`${id}-out${i}`, `Out ${i + 1}`)),
      })
    }
    for (let i = 0; i < ADERN; i++) {
      cables.push({
        id: `k${p}-${i}`, name: `Ch ${i + 1}`, type: 'Audio', color: '#3b82f6',
        fromEquipmentId: `sb${p}`, fromPortId: `sb${p}-out${i}`,
        toEquipmentId: `rack${p}`, toPortId: `rack${p}-in${i}`, notes: '',
      })
    }
  }
  const jetzt = new Date().toISOString()
  return {
    metadata: { name: 'Strang-Messung', description: '', createdAt: jetzt, updatedAt: jetzt },
    equipment, cables, canvasState: { x: 40, y: 40, zoom: Number(process.env.ZOOM || 0.5) },
  }
}

const browser = await chromium.launch({
  args: ['--no-sandbox'],
  ...(process.env.CP_CHROME ? { executablePath: process.env.CP_CHROME } : {}),
})

const lauf = async (paare, straenge) => {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  const page = await ctx.newPage()
  await page.addInitScript(
    ([roh, an]) => {
      if (sessionStorage.getItem('strang-messung')) return
      sessionStorage.setItem('strang-messung', '1')
      localStorage.setItem('cable-planner.tour.seen.v1', '1')
      localStorage.setItem('cable-planner:settings', JSON.stringify({ onboardingDone: true }))
      localStorage.setItem('cable-planner:projectAutosave', roh)
      localStorage.setItem('cable-planner:ui', JSON.stringify({ kabelStraenge: an }))
      window.__lange = []
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__lange.push(e.duration)
      }).observe({ type: 'longtask', buffered: true })
    },
    [JSON.stringify(plan(paare)), straenge],
  )
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 120_000 })
  await erststartOverlayWeg(page, { lautScheitern: false })
  await page.waitForSelector('.react-flow__edge', { timeout: 60_000 })
  await page.waitForTimeout(6000)
  const laden = await page.evaluate(() => window.__lange.splice(0))
  if (BILD) await page.screenshot({ path: `${BILD}/strang-${paare}-${straenge ? 'an' : 'aus'}.png` })
  // Klick auf die Mitte eines Kabels des ersten Paares (auf der Strecke).
  const kante = page.locator('.react-flow__edge-path').first()
  const box = await kante.boundingBox()
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(1500)
  const klick = await page.evaluate(() => window.__lange.splice(0))
  if (BILD) await page.screenshot({ path: `${BILD}/strang-${paare}-${straenge ? 'an' : 'aus'}-klick.png` })
  const kanten = await page.locator('.react-flow__edge').count()
  await ctx.close()
  const sum = (a) => Math.round(a.reduce((s, v) => s + v, 0))
  return {
    paare, kabel: paare * ADERN, straenge, kantenImDom: kanten,
    ladenLangeMs: sum(laden), ladenMaxMs: Math.round(Math.max(0, ...laden)),
    klickLangeMs: sum(klick), klickMaxMs: Math.round(Math.max(0, ...klick)),
  }
}

for (const paare of GROESSEN) {
  for (const an of [false, true]) console.log(JSON.stringify(await lauf(paare, an)))
}
await browser.close()
