#!/usr/bin/env node
// #1056 — echte Kette fuer die Spracheingabe: Satz -> Audio -> Whisper lokal ->
// Text, der in tests/sprachKabelEchteSaetze.test.ts durch den Parser geht.
//
// Stimmen: macOS-Stimmen per `say` (`anna`, Name klein; die Eloquence-Stimmen wie Flo oder Eddy
// sprechen so undeutlich, dass Whisper Kauderwelsch liefert — kein Massstab) und `lars`
// (Stimmklon, Skill lzm-stimme; laeuft nur, wo er eingerichtet ist). Whisper ohne Vokabel-Prompt:
// das macOS-Diktat, das die App in Electron nutzt, kennt die Geraetenamen auch
// nicht — mit Prompt waeren die Testdaten freundlicher als die Wirklichkeit.
//
//   node scripts/sprache/transkribieren.mjs [anna|lars|alle] [s01,s07 …]
//   WHISPER_MODELL=…/ggml-large-v3-turbo.bin   (Vorgabe: ~/.cache/whisper-cpp/)
//
// Schreibt `transkripte.<stimme>` in tests/fixtures/sprachKabel/echteSaetze.json.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const DATEI = new URL('../../tests/fixtures/sprachKabel/echteSaetze.json', import.meta.url)
const MODELL = process.env.WHISPER_MODELL ?? join(homedir(), '.cache/whisper-cpp/ggml-large-v3-turbo.bin')
const STIMME_KLON = process.env.LZM_STIMME ?? join(homedir(), '.claude/skills/lzm-stimme/stimme')
const wahl = process.argv[2] ?? 'anna'
const stimmen = wahl === 'alle' ? ['anna', 'lars'] : [wahl]

const nur = process.argv[3]?.split(',')
const daten = JSON.parse(readFileSync(DATEI, 'utf8'))
if (nur) daten.saetze = daten.saetze.filter((s) => nur.includes(s.id))
const arbeit = mkdtempSync(join(tmpdir(), 'sprachkabel-'))
const lauf = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

const auf16k = (quelle, ziel) => lauf('ffmpeg', ['-y', '-loglevel', 'error', '-i', quelle, '-ar', '16000', '-ac', '1', ziel])

const whisper = (wav) =>
  lauf('whisper-cli', ['-m', MODELL, '-l', 'de', '-nt', '-np', '-f', wav])
    .replace(/\s+/g, ' ')
    .trim()

const audioSay = (stimme) =>
  Object.fromEntries(
    daten.saetze.map((s) => {
      const aiff = join(arbeit, `${stimme}-${s.id}.aiff`)
      lauf('say', ['-v', stimme[0].toUpperCase() + stimme.slice(1), '-o', aiff, s.gesprochen])
      return [s.id, aiff]
    }),
  )

const audioLars = () => {
  if (!existsSync(STIMME_KLON)) throw new Error(`Stimmklon fehlt: ${STIMME_KLON}`)
  const skript = join(arbeit, 'skript.md')
  // Szenen S1 … Sn in der Reihenfolge der Saetze (Format des Stimmklons).
  writeFileSync(skript, daten.saetze.map((s, i) => `## S${i + 1}\n\n> ${s.gesprochen}\n`).join('\n'))
  const ziel = join(arbeit, 'lars')
  execFileSync(STIMME_KLON, ['skript', skript, '-z', ziel], { stdio: 'inherit' })
  return Object.fromEntries(daten.saetze.map((s, i) => [s.id, join(ziel, `S${i + 1}.wav`)]))
}

for (const stimme of stimmen) {
  const audio = stimme === 'lars' ? audioLars() : audioSay(stimme)
  for (const s of daten.saetze) {
    const wav = join(arbeit, `${stimme}-${s.id}.wav`)
    auf16k(audio[s.id], wav)
    const text = whisper(wav)
    console.log(`${s.id} ${stimme}: ${text}`)
    // Frisch lesen und nur das eigene Feld setzen: ein Lauf je Stimme darf
    // parallel laufen, und die Saetze darf man waehrenddessen bearbeiten.
    const jetzt = JSON.parse(readFileSync(DATEI, 'utf8'))
    const ziel = jetzt.saetze.find((x) => x.id === s.id)
    if (ziel?.gesprochen !== s.gesprochen) continue
    ziel.transkripte = { ...(ziel.transkripte ?? {}), [stimme]: text }
    writeFileSync(DATEI, `${JSON.stringify(jetzt, null, 2)}\n`)
  }
}
