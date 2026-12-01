// Vorher/Nachher-Aufnahme der Geraete-Eigenschaften (#1420): alle Module an,
// eine Kamera und ein Mischer aus dem Beispielprojekt, im Browser gegen den
// Vite-Dev-Server.
//
//   npx vite --port 4281 &   node scripts/eigenschaften/aufnahme.mjs <ziel-ordner> <praefix>
//
// CP_URL (Vorgabe http://127.0.0.1:4281/), CP_CHROME (Vorgabe: Chrome unter
// /Applications). Haelt das Panel in voller Hoehe fest, nicht nur den
// sichtbaren Ausschnitt — sonst zeigt ein Vorher/Nachher nur die ersten
// zehn Zeilen.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
// Spiegel von MODULE_IDS in src/renderer/lib/modules.ts; ein fehlendes Modul
// faellt beim Laden auf seine Vorgabe zurueck, ein ueberzaehliges wird ignoriert.
const MODULE_IDS_FUER_AUFNAHME = ['festinstallation', 'mobile', 'rentman', 'rental', 'netbox', 'switching', 'gebaeude']

const [ziel = '.', praefix = 'shot'] = process.argv.slice(2)
mkdirSync(ziel, { recursive: true })
const url = process.env.CP_URL ?? 'http://127.0.0.1:4281/'
const b = await chromium.launch({
  executablePath: process.env.CP_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
})
const c = await b.newContext({ viewport: { width: 1500, height: 1000 }, locale: 'de-DE', colorScheme: 'light' })
await c.addInitScript((ids) => {
  if (sessionStorage.getItem('aufnahme')) return
  sessionStorage.setItem('aufnahme', '1')
  localStorage.clear()
  localStorage.setItem(
    'cable-planner:settings',
    JSON.stringify({ enabledModules: Object.fromEntries(ids.map((id) => [id, true])), onboardingDone: true }),
  )
}, MODULE_IDS_FUER_AUFNAHME)
const p = await c.newPage()
p.on('pageerror', (e) => console.log('pageerror:', e.message.slice(0, 200)))
await p.goto(url)
await p.waitForTimeout(4000)
for (let i = 0; i < 6; i++) {
  const knopf = p.locator('.cp-modal-backdrop').getByRole('button', { name: /End tour|Tour beenden|Beenden|Skip|Überspringen|Fertig|Decide later|Später|Schließen|Close/i })
  if (await knopf.count()) await knopf.first().click({ timeout: 1500 }).catch(() => {})
  await p.keyboard.press('Escape').catch(() => {})
  await p.waitForTimeout(300)
}
const demo = p.getByRole('button', { name: /Load example project|Beispielprojekt laden/i })
if (await demo.count()) {
  await demo.first().click()
  await p.waitForTimeout(2500)
}

const panelVoll = async (datei) => {
  // Die Leiste scrollt in sich; fuer das Bild darf sie so hoch werden, wie sie ist.
  const hoehe = await p.evaluate(() => {
    const fs = document.querySelector('fieldset')
    let el = fs?.parentElement
    while (el && el !== document.body) {
      const s = getComputedStyle(el)
      if (/(auto|scroll)/.test(s.overflowY)) { el.style.overflow = 'visible'; el.style.maxHeight = 'none' }
      el = el.parentElement
    }
    return Math.ceil((fs?.getBoundingClientRect().bottom ?? 1000) + 40)
  })
  await p.setViewportSize({ width: 1500, height: Math.max(1000, hoehe) })
  await p.waitForTimeout(500)
  const box = await p.evaluate(() => {
    const r = document.querySelector('fieldset')?.parentElement?.getBoundingClientRect()
    return r ? { x: r.x - 8, y: 0, width: r.width + 16, height: r.bottom + 16 } : null
  })
  await p.screenshot({ path: join(ziel, datei), clip: box ?? undefined, fullPage: !box })
  await p.setViewportSize({ width: 1500, height: 1000 })
}

for (const [name, muster] of [['kamera', /Camera 1|Kamera 1/], ['mischer', /mixer|Mischer|ATEM/i]]) {
  const knoten = p.locator('.react-flow__node', { hasText: muster }).first()
  if (!(await knoten.count())) { console.log('kein Knoten fuer', name); continue }
  await knoten.click({ position: { x: 40, y: 10 } })
  await p.waitForTimeout(900)
  await panelVoll(`${praefix}-${name}.png`)
  console.log('aufgenommen', `${praefix}-${name}.png`)
}
await b.close()
