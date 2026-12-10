#!/usr/bin/env node
// Tastatur der Rueckfragen im echten Fenster (#1387): Enter bestaetigt, Esc
// und das X brechen ab. `node scripts/dialog-konzept/tasten.mjs <port>` gegen
// einen laufenden `vite --port <port>` (nicht 4181).
import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
const p = await b.newPage()
await p.goto(`http://localhost:${process.argv[2]}/`, { waitUntil: 'networkidle' })
await p.waitForTimeout(1500)
import { erststartOverlayWeg } from '../lib/erststartOverlay.mjs'
await erststartOverlayWeg(p, { lautScheitern: false })
const lauf = async (mod, call, key) => {
  await p.evaluate(`window.__r='offen'; import('/src/renderer/lib/${mod}.tsx').then(m => { m.${call}.then(v => { window.__r = JSON.stringify(v) }) })`)
  await p.waitForTimeout(500)
  if (key) await p.keyboard.press(key)
  await p.waitForTimeout(300)
  const r = await p.evaluate('window.__r'); const rest = await p.locator('[role=dialog]').count()
  console.log(mod, key, '→', r, 'offen:', rest)
}
await lauf('confirmDialog', "confirmDialog('x')", 'Enter')
await lauf('confirmDialog', "confirmDialog('x')", 'Escape')
await lauf('promptDialog', "promptDialog('x','abc')", 'Enter')
await lauf('promptDialog', "promptDialog('x','abc')", 'Escape')
await lauf('infoDialog', "infoDialog('x')", 'Enter')
await lauf('venueScopeDialog', "venueScopeDialog(1,'v')", 'Escape')
await p.evaluate(`window.__r='offen'; import('/src/renderer/lib/confirmDialog.tsx').then(m => { m.confirmDialog("x").then(v => { window.__r = JSON.stringify(v) }) })`)
await p.waitForTimeout(400); await p.click('[data-dialog-close]'); await p.waitForTimeout(300)
console.log('X-Klick →', await p.evaluate('window.__r'))
await b.close()
