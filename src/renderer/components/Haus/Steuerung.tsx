// ───────────────────────────────────────────────────────────────────────────
// Steuerung — welche Klinken der Haussteuerung stehen der Show offen?
//
// Das ist `cable#667` (KNX, DALI, Crestron, Vissonic), und zwar in der Form,
// die ADR-006 dafür festlegt: **nur die benannten Klinken, nicht das
// Bus-Modell.** Kein Gruppenadressbaum, keine Vorschaltgeräte, keine
// Programmzeilen. Der Plan will wissen, was er ansprechen darf und was das
// bewirkt.
//
// Eine Klinke ist deshalb ein VERTRAGSGEGENSTAND: jemand hat sie freigegeben
// und beschrieben. „Bedeutung" ist Klartext vom Betreiber und kein Pflichtfeld
// aus Ordnungsliebe — eine Adresse ohne Bedeutung ist eine Nummer, die jemand
// schaltet, ohne zu wissen, was passiert.
// ───────────────────────────────────────────────────────────────────────────
import { PanelHint } from '../shared/PanelHint'
import { useState } from 'react'
import { useT, type Uebersetzen } from './i18n'
import { TabelleRahmen } from './TabelleRahmen'
import { Anlegen, Feld } from './Formular'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { steuerklinken } from '../../haus/vertrag'
import { adresseMehrdeutig } from '../../haus/gebaeudeAuskunft'
import { ADRESSARTEN, type Adressart, type Steuersystem } from '../../haus/modell'
import { leseEtsExport, type EtsBefund, type EtsKandidat } from '../../haus/etsImport'

const SYSTEME: Steuersystem[] = ['knx', 'dali', 'crestron', 'vissonic', 'sonstige']

export function Steuerung() {
  const { t } = useT()
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const klinkeAnlegen = useGebaeudeStore((s) => s.klinkeAnlegen)
  const [system, setSystem] = useState<Steuersystem>('knx')
  const [adresse, setAdresse] = useState('')
  const [bedeutung, setBedeutung] = useState('')
  const [richtung, setRichtung] = useState<'lesen' | 'schalten'>('schalten')
  // Issue #2 — Pflicht, wo das System Adressarten kennt (DALI, Crestron,
  // Vissonic), und nur dort. Begruendung an `Steuerklinke.adressart`.
  const [adressart, setAdressart] = useState<Adressart>('kurz')
  const arten = ADRESSARTEN[system]
  const brauchtAdressart = arten.length > 0
  const artText = adressartText(t)

  const klinken = steuerklinken(gebaeude)

  return (
    <section>
      <Anlegen
        titel={t('geb.control.create.head', 'Release a control hook')}
        leer={gebaeude.klinken.length === 0}
        onAbsenden={() => {
          const a = adresse.trim()
          const b = bedeutung.trim()
          // Beides verlangt: eine Adresse ohne Bedeutung ist eine Nummer,
          // die jemand schaltet, ohne zu wissen, was passiert.
          if (!a || !b) return
          klinkeAnlegen({
            system,
            adresse: a,
            richtung,
            bedeutung: b,
            ...(brauchtAdressart ? { adressart } : {}),
          })
          setAdresse('')
          setBedeutung('')
        }}
      >
        <Feld name={t('geb.control.system', 'System')} schmal>
          <select
            value={system}
            onChange={(e) => {
              const neu = e.target.value as Steuersystem
              setSystem(neu)
              // Keine Art aus dem alten System mitnehmen: DALI-„kurz" an
              // einem Mischer waere eine Auskunft, die niemand gegeben hat.
              if (ADRESSARTEN[neu].length > 0) setAdressart(ADRESSARTEN[neu][0])
            }}
          >
            {SYSTEME.map((s) => (
              <option key={s} value={s}>
                {s.toUpperCase()}
              </option>
            ))}
          </select>
        </Feld>
        <Feld name={t('geb.control.address', 'Address')} schmal>
          <input value={adresse} onChange={(e) => setAdresse(e.target.value)} />
        </Feld>
        {brauchtAdressart && (
          <Feld name={t('geb.control.addressKind', 'Address kind')}>
            <select value={adressart} onChange={(e) => setAdressart(e.target.value as Adressart)}>
              {/* Die Kennungen bleiben, was sie sind — Werte im Datensatz.
                  Übersetzt wird, was davor steht. */}
              {arten.map((a) => (
                <option key={a} value={a}>
                  {artText[a].lang}
                </option>
              ))}
            </select>
          </Feld>
        )}
        <Feld name={t('geb.control.direction', 'Direction')} schmal>
          <select value={richtung} onChange={(e) => setRichtung(e.target.value as 'lesen' | 'schalten')}>
            <option value="schalten">{t('geb.control.direction.write', 'switch')}</option>
            <option value="lesen">{t('geb.control.direction.read', 'read')}</option>
          </select>
        </Feld>
        <Feld name={t('geb.control.meaning', 'Meaning')}>
          <input
            value={bedeutung}
            onChange={(e) => setBedeutung(e.target.value)}
            placeholder={t('geb.control.meaning.placeholder', 'What happens when it is used')}
          />
        </Feld>
        <button type="submit" className="knopf-primaer" disabled={!adresse.trim() || !bedeutung.trim()}>
          {t('geb.control.release', 'Release')}
        </button>
      </Anlegen>

      {/* ─── ETS-IMPORT (#2) ───────────────────────────────────────────
          Der Leser liefert KANDIDATEN. Eine ETS-Datei enthaelt alle
          Gruppenadressen des Hauses — auch Notlicht, Jalousien und
          Heizung. Sie alle zu Klinken zu machen hiesse, eine Freigabe zu
          erfinden, die niemand erteilt hat. */}
      <EtsEinlesen />

      {klinken.length === 0 ? (
        <div className="leer-flaeche">
          <p className="leer">
            {t(
              'geb.control.empty',
              'No hook released. As long as nothing stands here, the show must not address the building control — and that is the right default: an address nobody has described is not a release.',
            )}
          </p>
        </div>
      ) : (
        <TabelleRahmen>
          <table>
            <caption>
              {t(
                'geb.control.table.caption',
                'Highlighted: an address without its kind. At DALI, "3" is one ballast, a group of thirty luminaires, or everything on the bus; at Vissonic, one camera or the one mixer output; at Crestron, digital 12 is not analog 12.',
              )}
            </caption>
            <thead>
              <tr>
                <th>{t('geb.control.system', 'System')}</th>
                <th>{t('geb.control.address', 'Address')}</th>
                <th>{t('geb.common.kind', 'Kind')}</th>
                <th>{t('geb.control.direction', 'Direction')}</th>
                <th>{t('geb.control.meaning', 'Meaning')}</th>
              </tr>
            </thead>
            <tbody>
              {klinken.map((k) => (
                /* Eine DALI-Klinke ohne Adressart faellt AUF und wird nicht
                   still als Kurzadresse gelesen. Das trifft Dokumente, die vor
                   dem Feld entstanden sind — und die kleinstmoegliche Reichweite
                   anzunehmen ist dort die gefaehrliche Annahme. */
                <tr key={k.id} className={adresseMehrdeutig(k) ? 'warnung' : undefined}>
                  <td>{k.system.toUpperCase()}</td>
                  <td>{k.adresse}</td>
                  {/* Bei DALI ist die Art die halbe Auskunft: „Gruppe 3"
                      und „Kurzadresse 3" schalten Verschiedenes. Wo sie
                      fehlt, steht ein Strich und keine Vermutung. */}
                  <td>
                    {k.adressart ? artText[k.adressart].kurz : '—'}
                  </td>
                  <td>
                    {k.richtung === 'schalten'
                      ? t('geb.control.direction.write', 'switch')
                      : t('geb.control.direction.read', 'read')}
                  </td>
                  <td>{k.bedeutung}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelleRahmen>
      )}
    </section>
  )
}

/** Beschriftung je Adressart — als Funktion, damit sie der gewaehlten Sprache folgt. */
function adressartText(t: Uebersetzen): Record<Adressart, { lang: string; kurz: string }> {
  return {
    kurz: {
      lang: t('geb.control.kind.short', 'Short address — one ballast'),
      kurz: t('geb.control.kind.short.short', 'short address'),
    },
    gruppe: {
      lang: t('geb.control.kind.group', 'Group — everything in this group'),
      kurz: t('geb.control.kind.group.short', 'group'),
    },
    broadcast: {
      lang: t('geb.control.kind.broadcast', 'Broadcast — EVERYTHING on the bus'),
      kurz: t('geb.control.kind.broadcast.short', 'broadcast'),
    },
    digital: {
      lang: t('geb.control.kind.digital', 'Digital join — on/off (0 or 1)'),
      kurz: t('geb.control.kind.digital.short', 'digital join'),
    },
    analog: {
      lang: t('geb.control.kind.analog', 'Analog join — value 0 to 65535'),
      kurz: t('geb.control.kind.analog.short', 'analog join'),
    },
    seriell: {
      lang: t('geb.control.kind.serial', 'Serial join — character string'),
      kurz: t('geb.control.kind.serial.short', 'serial join'),
    },
    kamera: {
      lang: t('geb.control.kind.camera', 'Camera — moves ONE camera (PTZ, preset)'),
      kurz: t('geb.control.kind.camera.short', 'camera'),
    },
    mischer: {
      lang: t('geb.control.kind.mixer', 'Mixer — changes THE output picture every screen shows'),
      kurz: t('geb.control.kind.mixer.short', 'mixer'),
    },
  }
}

/**
 * Gruppenadressen aus dem ETS-Export uebernehmen.
 *
 * Drei Schritte, und der mittlere ist der Punkt: lesen, AUSWAEHLEN,
 * freigeben. Ohne den mittleren waere der Import ein Knopf, der das ganze
 * Haus freigibt.
 *
 * Die Bedeutung ist auch hier Pflicht. Der Gruppenname aus der ETS steht als
 * Vorschlag im Feld — er stammt vom Programmierer der Anlage und nicht vom
 * Betreiber, der freigibt, und er laesst sich deshalb ueberschreiben.
 */
function EtsEinlesen() {
  const { t, format } = useT()
  const klinkeAnlegen = useGebaeudeStore((s) => s.klinkeAnlegen)
  const [befund, setBefund] = useState<EtsBefund | null>(null)
  const [gewaehlt, setGewaehlt] = useState<Record<string, boolean>>({})
  const [bedeutungen, setBedeutungen] = useState<Record<string, string>>({})
  const [richtungen, setRichtungen] = useState<Record<string, 'lesen' | 'schalten'>>({})
  const [uebernommen, setUebernommen] = useState(0)

  const einlesen = async (datei: File) => {
    const b = leseEtsExport(await datei.text(), t)
    setBefund(b)
    setUebernommen(0)
    setGewaehlt({})
    setRichtungen({})
    setBedeutungen(
      Object.fromEntries(b.kandidaten.map((k: EtsKandidat) => [k.adresse, k.name])),
    )
  }

  const freigeben = () => {
    const nehmen = (befund?.kandidaten ?? []).filter(
      (k) => gewaehlt[k.adresse] && (bedeutungen[k.adresse] ?? '').trim(),
    )
    for (const k of nehmen) {
      klinkeAnlegen({
        system: 'knx',
        adresse: k.adresse,
        // Die Vorgabe ist die harmlose Haelfte: Lesen aendert nichts.
        richtung: richtungen[k.adresse] ?? 'lesen',
        bedeutung: (bedeutungen[k.adresse] ?? '').trim(),
      })
    }
    setUebernommen(nehmen.length)
    setBefund(null)
  }

  const offen = (befund?.kandidaten ?? []).filter(
    (k) => gewaehlt[k.adresse] && !(bedeutungen[k.adresse] ?? '').trim(),
  ).length
  const bereit = (befund?.kandidaten ?? []).filter(
    (k) => gewaehlt[k.adresse] && (bedeutungen[k.adresse] ?? '').trim(),
  ).length

  return (
    <div className="block">
      <h3>{t('geb.ets.head', 'Import KNX group addresses (ETS export)')}</h3>
      <PanelHint
        className="hinweis"
        text={t(
          'geb.ets.intro',
          'Reads the group address export ETS writes (CSV) — not the .knxproj project file. Nothing is released by reading: pick the addresses the show may use and say what each one does.',
        )}
      />
      <input
        type="file"
        accept=".csv,text/csv,text/plain"
        aria-label={t('geb.ets.file', 'ETS group address export (CSV)')}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void einlesen(f)
        }}
      />

      {uebernommen > 0 && (
        <p className="befund ja">
          {format(t('geb.ets.done', '{n} hooks released.'), { n: uebernommen })}
        </p>
      )}

      {befund && (
        <>
          <p>
            {format(
              t('geb.ets.found', '{n} group addresses · {ordner} folder rows skipped · {unlesbar} unreadable'),
              { n: befund.kandidaten.length, ordner: befund.ordner, unlesbar: befund.unlesbar },
            )}
            {befund.doppelt.length > 0 && (
              <>
                {' · '}
                {format(t('geb.ets.duplicates', '{n} duplicate addresses — the first one wins'), {
                  n: befund.doppelt.length,
                })}
              </>
            )}
          </p>
          {befund.grund && <p className="befund nein">{befund.grund}</p>}

          {befund.kandidaten.length > 0 && (
            <>
              <TabelleRahmen>
                <table>
                  <caption>
                    {t(
                      'geb.ets.table.caption',
                      'The group name from ETS is a suggestion for the meaning, not a substitute: it comes from whoever programmed the installation, not from whoever releases the hook.',
                    )}
                  </caption>
                  <thead>
                    <tr>
                      <th>{t('geb.ets.take', 'Take')}</th>
                      <th>{t('geb.control.address', 'Address')}</th>
                      <th>{t('geb.ets.datapoint', 'Datapoint')}</th>
                      <th>{t('geb.control.direction', 'Direction')}</th>
                      <th>{t('geb.control.meaning', 'Meaning')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {befund.kandidaten.map((k) => (
                      <tr key={k.adresse}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={format(t('geb.ets.takeOne', 'Release {address}'), {
                              address: k.adresse,
                            })}
                            checked={!!gewaehlt[k.adresse]}
                            onChange={(e) =>
                              setGewaehlt((g) => ({ ...g, [k.adresse]: e.target.checked }))
                            }
                          />
                        </td>
                        <td>{k.adresse}</td>
                        <td>{k.datenpunkt ?? '—'}</td>
                        <td>
                          <select
                            aria-label={format(t('geb.ets.directionOf', 'Direction for {address}'), {
                              address: k.adresse,
                            })}
                            value={richtungen[k.adresse] ?? 'lesen'}
                            onChange={(e) =>
                              setRichtungen((r) => ({
                                ...r,
                                [k.adresse]: e.target.value as 'lesen' | 'schalten',
                              }))
                            }
                          >
                            <option value="lesen">{t('geb.control.direction.read', 'read')}</option>
                            <option value="schalten">{t('geb.control.direction.write', 'switch')}</option>
                          </select>
                        </td>
                        <td>
                          <input
                            aria-label={format(t('geb.ets.meaningOf', 'Meaning of {address}'), {
                              address: k.adresse,
                            })}
                            value={bedeutungen[k.adresse] ?? ''}
                            placeholder={t('geb.control.meaning.placeholder', 'What happens when it is used')}
                            onChange={(e) =>
                              setBedeutungen((b) => ({ ...b, [k.adresse]: e.target.value }))
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelleRahmen>

              {offen > 0 && (
                <p className="befund offen">
                  {format(
                    t('geb.ets.needMeaning', '{n} of the picked addresses have no meaning yet — they stay out.'),
                    { n: offen },
                  )}
                </p>
              )}
              <button type="button" className="knopf-primaer" disabled={bereit === 0} onClick={freigeben}>
                {format(t('geb.ets.release', 'Release {n} hooks'), { n: bereit })}
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}
