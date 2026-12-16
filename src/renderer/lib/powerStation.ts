/**
 * Powerstation / Akku als Stromquelle (#1459). Rein rechnerisch, ohne Store.
 *
 * Zwei Grenzen statt einer: Energie (Wh) bestimmt die Laufzeit, die
 * Dauerleistung (W) bestimmt, ob die Station ueberhaupt durchhaelt. Ueber
 * der Dauerleistung loest sie aus, lange bevor der Akku leer ist; die
 * Spitzenleistung ist keine Betriebsleistung und fliesst nie in die Ampel.
 *
 * Die Laufzeit ist die Zahl bei konstanter Volllast. Dimmen verlaengert sie,
 * Wechselrichterverluste und Kaelte verkuerzen sie — das sagt die Anzeige
 * (`POWER_STATION_HINWEIS`), nicht eine Fussnote.
 */
export interface PowerStationSpec {
  /** Nutzbare Energie in Wh (Herstellerangabe). */
  energyWh: number
  /** Dauerleistung in W (Herstellerangabe). */
  continuousW: number
  /** Spitzenleistung in W — nur Information, keine Betriebsleistung. */
  peakW?: number
}

export type PowerStationAmpel = 'green' | 'yellow' | 'red'

export interface PowerStationReading {
  loadW: number
  /** Last / Dauerleistung (0 wenn keine Dauerleistung angegeben). */
  fraction: number
  ampel: PowerStationAmpel
  /** Laufzeit in Minuten bei konstanter Last; undefined ohne Last oder Energie. */
  runtimeMin?: number
}

export const POWER_STATION_HINWEIS =
  'Runtime at constant full load. Dimming extends it; inverter losses and cold shorten it. Above the continuous rating the station trips long before the battery is empty; peak power is not operating power.'

/** Grün bis 80 % der Dauerleistung, gelb bis 100 %, rot darüber. */
export const powerStationAmpel = (loadW: number, continuousW: number): PowerStationAmpel => {
  if (!(continuousW > 0)) return loadW > 0 ? 'red' : 'green'
  const f = loadW / continuousW
  return f <= 0.8 ? 'green' : f <= 1 ? 'yellow' : 'red'
}

export const powerStationReading = (spec: PowerStationSpec, loadW: number): PowerStationReading => {
  const load = Math.max(0, loadW)
  const runtimeMin =
    load > 0 && spec.energyWh > 0 ? (spec.energyWh / load) * 60 : undefined
  return {
    loadW: load,
    fraction: spec.continuousW > 0 ? load / spec.continuousW : 0,
    ampel: powerStationAmpel(load, spec.continuousW),
    runtimeMin,
  }
}

export const formatRuntime = (min: number): string =>
  min >= 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min` : `${Math.round(min)} min`
