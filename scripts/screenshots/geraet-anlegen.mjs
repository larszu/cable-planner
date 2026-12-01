/**
 * Screenshots of the "Create device" dialog (#1383) from the BUILT Electron
 * app, light and dark, empty and with a library search typed in.
 *
 *   npm run build && node scripts/screenshots/geraet-anlegen.mjs [prefix]
 *
 * Output: $CP_UI_SHOTS (default <tmpdir>/cable-planner-ui-shots).
 */
import { _electron as electron } from 'playwright-core'
import { erststartOverlayWeg } from '../lib/erststartOverlay.mjs'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OUT = process.env.CP_UI_SHOTS || join(tmpdir(), 'cable-planner-ui-shots')
const PREFIX = process.argv[2] || 'geraet-anlegen'
mkdirSync(OUT, { recursive: true })

// Fresh profile: no state of a previous run leaks into the shot.
const profil = mkdtempSync(join(tmpdir(), 'cp-shot-'))
const app = await electron.launch({
  args: ['.', '--no-sandbox', '--disable-gpu', `--user-data-dir=${profil}`],
})
const win = await app.firstWindow({ timeout: 30000 })
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0]
  w?.setSize(1440, 900)
  w?.show()
})
await win.waitForLoadState('domcontentloaded')
await win.waitForTimeout(3500)
await erststartOverlayWeg(win)


const oeffnen = async () => {
  await win.getByTitle(/Create new device or category|Neues Gerät oder neue Kategorie/).first().click()
  await win.getByRole('menuitem', { name: /New device|Neues Gerät/ }).first().click()
    .catch(() => win.getByText(/^(New device…|Neues Gerät…)$/).first().click())
  await win.getByRole('dialog').last().waitFor()
  await win.waitForTimeout(400)
}

for (const scheme of ['dark', 'light']) {
  await win.emulateMedia({ colorScheme: scheme })
  await oeffnen()
  // Element shots never settle (the panel animates in); clip the window instead.
  const box = await win.getByRole('dialog').last().boundingBox()
  await win.screenshot({ path: join(OUT, `${PREFIX}-${scheme}-leer.png`), clip: box ?? undefined })
  await win.keyboard.type('ATEM')
  await win.waitForTimeout(400)
  const box2 = await win.getByRole('dialog').last().boundingBox()
  await win.screenshot({ path: join(OUT, `${PREFIX}-${scheme}-suche.png`), clip: box2 ?? undefined })
  // Take the first hit as template: the port groups open filled in.
  const vorlage = win.getByRole('dialog').last().getByRole('button', { name: /Als Vorlage nutzen|Use as template/ }).first()
  if (await vorlage.count()) {
    await vorlage.click()
    await win.waitForTimeout(400)
    const box3 = await win.getByRole('dialog').last().boundingBox()
    await win.screenshot({ path: join(OUT, `${PREFIX}-${scheme}-vorlage.png`), clip: box3 ?? undefined })
  }
  await win.getByRole('dialog').last().getByRole('button', { name: /^(Abbrechen|Cancel)$/ }).last().click()
  await win.waitForTimeout(400)
  console.log('captured', scheme)
}
await app.close()
console.log('shots in', OUT)
