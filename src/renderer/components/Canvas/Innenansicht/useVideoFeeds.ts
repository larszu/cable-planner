// #1376 Stufe 2 — welche Live-Feeds LZ Scopes gerade anbietet. Fragt alle
// fuenf Sekunden nach, solange die Ansicht offen ist: Feeds entstehen und
// verschwinden, wenn dort ein Ausgabefenster auf- oder zugeht.
import { useEffect, useState } from 'react'
import { useSettingsStore } from '../../../store/settingsStore'
import { feedOrigin, listFeeds } from '../../../lib/switching'

export interface VideoFeeds {
  /** `null`: der eingetragene Rechner ist kein gueltiger Name. */
  origin: string | null
  feeds: string[]
  /** `idle` bis zur ersten Antwort; `offline`: niemand antwortet dort. */
  status: 'idle' | 'ok' | 'offline' | 'badHost'
}

const TAKT_MS = 5000

export const useVideoFeeds = (): VideoFeeds => {
  const host = useSettingsStore((s) => s.videoFeedHost)
  const origin = feedOrigin(host)
  const [stand, setStand] = useState<{ origin: string; feeds: string[]; ok: boolean } | null>(null)

  useEffect(() => {
    if (!origin) return
    let aktiv = true
    let ctl: AbortController | null = null
    const holen = () => {
      ctl?.abort()
      ctl = new AbortController()
      const timer = setTimeout(() => ctl?.abort(), 3000)
      listFeeds(origin, ctl.signal)
        .then((feeds) => aktiv && setStand({ origin, feeds, ok: true }))
        .catch(() => aktiv && setStand({ origin, feeds: [], ok: false }))
        .finally(() => clearTimeout(timer))
    }
    holen()
    const id = setInterval(holen, TAKT_MS)
    return () => {
      aktiv = false
      clearInterval(id)
      ctl?.abort()
    }
  }, [origin])

  if (!origin) return { origin: null, feeds: [], status: 'badHost' }
  if (!stand || stand.origin !== origin) return { origin, feeds: [], status: 'idle' }
  return { origin, feeds: stand.feeds, status: stand.ok ? 'ok' : 'offline' }
}
