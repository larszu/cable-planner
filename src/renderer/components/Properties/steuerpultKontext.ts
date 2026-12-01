import { createContext } from 'react'

/** #1420 — in der Steuerung am Geraet stehen dieselben Abschnitte wie in den
 *  Eigenschaften, aber als offene Karten: kein Aufklappen, kein Filter, keine
 *  Leer-Zeile. `PropertySection` liest das hier. */
export const ImSteuerpult = createContext(false)
