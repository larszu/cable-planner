#!/usr/bin/env node
// Vorher/Nachher-Aufnahmen fuer die Dialog-Umstellung (#1387).
//
//   node scripts/dialog-konzept/aufnahmen.mjs <port> <ausgabeordner> [name …]
//
// Braucht einen laufenden `vite --port <port>` (NICHT 4181 — das ist die
// Entwickler-Instanz) und Chrome. Jeder Dialog wird ueber ein Modul geoeffnet,
// das Vite aus dem Quelltext ausliefert (`import('/src/…')`), also ohne sich
// durch Menues zu klicken; die Rueckfragen sind ohnehin nur so erreichbar,
// ohne einen echten Ausloeser (Kategorie loeschen, Vorlage speichern …)
// nachzustellen.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { erststartOverlayWeg } from '../lib/erststartOverlay.mjs'

const [port, aus, ...namen] = process.argv.slice(2)
if (!port || !aus) {
  console.error('Aufruf: aufnahmen.mjs <port> <ausgabeordner> [name …]')
  process.exit(2)
}
if (port === '4181') {
  console.error('Port 4181 gehoert der Entwickler-Instanz — anderen Port nehmen.')
  process.exit(2)
}

/** Name → Ausdruck im Fenster, der den Dialog oeffnet (nicht abwarten). */
const OEFFNER = {
  confirm: `import('/src/renderer/lib/confirmDialog.tsx').then((m) => { m.confirmDialog('Delete 3 cables?', { body: 'The cables are removed from the plan. Undo brings them back.', destructive: true, okLabel: 'Delete' }) })`,
  prompt: `import('/src/renderer/lib/promptDialog.tsx').then((m) => { m.promptDialog('New connector type (e.g. "Speakon NL4"):', 'Speakon NL4') })`,
  info: `import('/src/renderer/lib/infoDialog.tsx').then((m) => { m.infoDialog('Export finished', { body: 'The PDF was saved next to the project.', tone: 'success' }) })`,
  venue: `import('/src/renderer/lib/venueScopeDialog.tsx').then((m) => { m.venueScopeDialog(4, 'Stadthalle') })`,
  unknown: `import('/src/renderer/lib/unknownDomainsDialog.tsx').then((m) => { m.unknownDomainsDialog(['light.fixtures'], ['intercom']) })`,
  kategorie: `import('/src/renderer/lib/kategorieLoeschenDialog.tsx').then((m) => { m.kategorieLoeschenDialog('Kamera', 3) })`,
  credential: `import('/src/renderer/lib/credentialChoiceDialog.tsx').then((m) => { m.credentialChoiceDialog(2, 'into the shared folder.') })`,
  // Fenster, die am uiStore haengen — derselbe Modul-Pfad wie in der App,
  // also dieselbe Store-Instanz.
  settings: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().openSettings() })`,
  delivery: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().setDeliveryOpen(true) })`,
  drum: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().setDrumMicingOpen(true) })`,
  wireless: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().setWirelessRigOpen(true) })`,
  reconcile: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().setReconcileOpen(true) })`,
  greengo: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().openGreenGoExport() })`,
  videohub: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().openVideohubExport() })`,
  rentman: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().openRentmanImport() })`,
  mvconfig: `import('/src/renderer/store/uiStore.ts').then((m) => { m.useUiStore.getState().openAtemMvConfig() })`,
}

const auswahl = namen.length ? namen : Object.keys(OEFFNER)
mkdirSync(aus, { recursive: true })

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
try {
  for (const schema of ['dark', 'light']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: schema })
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
    await erststartOverlayWeg(page, { lautScheitern: false })
    for (const name of auswahl) {
      const oeffner = OEFFNER[name]
      if (!oeffner) {
        console.error(`unbekannt: ${name}`)
        continue
      }
      await page.evaluate(oeffner)
      await page.waitForTimeout(700)
      const datei = join(aus, `${name}-${schema}.png`)
      await page.screenshot({ path: datei })
      console.log(datei)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
