import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CloudCallError, projectFromCloud, pushToCloud, type CloudApi } from '../src/renderer/lib/cloud'
import * as http from '../src/renderer/lib/cloudProjectsClient'
import type { CablePlannerProject } from '../src/renderer/types/project'

// ---------------------------------------------------------------------------
// #1350 — Cloud-Sync mit zwei Geraeten, automatisiert.
//
// Zwei Clients sprechen ueber ECHTES HTTP (fetch gegen einen lokalen
// node:http-Server) mit dem Vertrag aus `cloudProjectsClient.ts`: Token,
// baseRev-Pruefung, 409 bei Konflikt. Der Server ist ein Nachbau dieses
// Vertrags (der echte lebt ausserhalb dieses Repos); geprueft wird hier die
// Client-Seite: Anlegen, zweites Geraet oeffnet, beide aendern, die zweite
// Speicherung fuehrt zusammen, beide landen auf demselben Stand.
// Nicht abgedeckt (braucht Konto/Handy): Lese-Link auf dem Handy (#870).
// ---------------------------------------------------------------------------

const TOKEN = 'test-token'
type Rev = { data: Record<string, unknown>; device: string; note: string }
const projekte = new Map<string, { name: string; revs: Rev[] }>()
let server: Server
let base = ''

const lies = (req: IncomingMessage) =>
  new Promise<Record<string, unknown>>((ok) => {
    let s = ''
    req.on('data', (c) => (s += c))
    req.on('end', () => ok(s ? JSON.parse(s) : {}))
  })

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
      res.end(JSON.stringify(body))
    }
    if (req.method === 'OPTIONS') {
      // Der Test laeuft im happy-dom-Fenster: fetch verlangt dort einen Preflight.
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type, x-requested-with',
        'access-control-allow-methods': 'GET, POST, PATCH, DELETE',
      })
      return res.end()
    }
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { error: 'unauthorized' })
    const url = new URL(req.url!, 'http://x')
    const body = await lies(req)
    const m = /^\/api\/cloud\/projects(?:\/([^/]+)\/revisions(?:\/(\w+))?)?$/.exec(url.pathname)
    if (!m) return send(404, { error: 'not-found' })
    const [, id, rev] = m
    const info = (pid: string) => ({
      id: pid, planner: 'cable', name: projekte.get(pid)!.name, headRev: projekte.get(pid)!.revs.length, createdAt: '', updatedAt: '',
    })
    if (!id && req.method === 'POST') {
      const pid = `p${projekte.size + 1}`
      projekte.set(pid, { name: String(body.name), revs: [{ data: body.data as Record<string, unknown>, device: String(body.device ?? ''), note: '' }] })
      return send(200, info(pid))
    }
    const p = id ? projekte.get(id) : undefined
    if (!p) return send(404, { error: 'not-found' })
    if (req.method === 'POST' && !rev) {
      if (body.baseRev !== p.revs.length) return send(409, { error: 'conflict', headRev: p.revs.length })
      p.revs.push({ data: body.data as Record<string, unknown>, device: String(body.device ?? ''), note: String(body.note ?? '') })
      return send(200, { rev: p.revs.length, unchanged: false })
    }
    if (req.method === 'GET' && rev) {
      const n = rev === 'head' ? p.revs.length : Number(rev)
      const r = p.revs[n - 1]
      if (!r) return send(404, { error: 'not-found' })
      return send(200, { projectId: id, name: p.name, rev: n, headRev: p.revs.length, createdAt: '', sha256: '', data: r.data })
    }
    return send(404, { error: 'not-found' })
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => new Promise<void>((ok) => server.close(() => ok())))

/** Der CloudApi, wie ihn der Renderer ueber IPC bekommt, hier direkt ueber HTTP. */
const apiMit = (token: string): CloudApi => {
  const uebersetze = async <T,>(f: () => Promise<T>): Promise<T> => {
    try {
      return await f()
    } catch (e) {
      if (e instanceof http.CloudConflict) throw new CloudCallError({ code: 'conflict', headRev: e.headRev })
      if (e instanceof http.CloudError) throw new CloudCallError({ code: e.code, status: e.status })
      throw e
    }
  }
  return {
    create: (s, name, input) => uebersetze(() => http.createCloudProject(s, token, 'cable', name, input)),
    save: (s, id, baseRev, input) => uebersetze(() => http.saveCloudRevision(s, token, id, baseRev, input)),
    revision: (s, id, rev) => uebersetze(() => http.getCloudRevision(s, token, id, rev)),
  } as unknown as CloudApi
}

const eq = (id: string, name: string) =>
  ({ id, name, category: 'Video', inputs: [], outputs: [], x: 0, y: 0 }) as unknown as CablePlannerProject['equipment'][number]
const cab = (id: string, from: string, to: string) =>
  ({ id, fromEquipmentId: from, toEquipmentId: to, fromPortId: 'o', toPortId: 'i', type: 'SDI' }) as unknown as CablePlannerProject['cables'][number]
const plan = (equipment: CablePlannerProject['equipment'], cables: CablePlannerProject['cables'] = []) =>
  ({ metadata: { name: 'Halle', description: '', createdAt: '', updatedAt: '' }, equipment, cables, canvasState: { x: 0, y: 0, zoom: 1 } }) as unknown as CablePlannerProject

/** Zweites Geraet: laedt die neueste Revision als lokales Projekt. */
const oeffnen = async (api: CloudApi, projectId: string) => projectFromCloud(base, await api.revision(base, projectId, 'head'))
const stand = (p: CablePlannerProject) => ({
  equipment: p.equipment.map((e) => `${e.id}:${e.name}`).sort(),
  cables: p.cables.map((c) => c.id).sort(),
})

describe('Cloud-Sync mit zwei Geraeten ueber echtes HTTP (#1350)', () => {
  it('beide aendern, die zweite Speicherung fuehrt zusammen, beide landen gleich', async () => {
    const api = apiMit(TOKEN)
    const a0 = await pushToCloud(api, base, plan([eq('A', 'Kamera'), eq('B', 'Mischer')]), { device: 'Laptop' })
    expect(a0.binding.rev).toBe(1)
    let laptop = { ...plan([eq('A', 'Kamera'), eq('B', 'Mischer')]), cloud: a0.binding }
    let ipad = await oeffnen(api, a0.binding.projectId)
    expect(stand(ipad)).toEqual(stand(laptop))

    // Beide arbeiten offline weiter.
    laptop = { ...laptop, equipment: [...laptop.equipment, eq('C', 'Monitor')] }
    ipad = { ...ipad, equipment: [eq('A', 'Kamera 1'), eq('B', 'Mischer')], cables: [cab('k1', 'A', 'B')] }

    const r1 = await pushToCloud(api, base, ipad, { device: 'iPad' })
    expect(r1.merged).toBeNull()
    expect(r1.binding.rev).toBe(2)
    const r2 = await pushToCloud(api, base, laptop, { device: 'Laptop' })
    expect(r2.merged).not.toBeNull()
    expect(r2.binding.rev).toBe(3)
    laptop = r2.merged!

    // Das iPad speichert erneut (ohne neue Aenderung): es muss auf Revision 3 aufschliessen.
    const r3 = await pushToCloud(api, base, { ...ipad, cloud: r1.binding }, { device: 'iPad' })
    ipad = r3.merged ?? { ...ipad, cloud: r3.binding }
    expect(stand(ipad)).toEqual(stand(laptop))
    expect(stand(laptop)).toEqual({ equipment: ['A:Kamera 1', 'B:Mischer', 'C:Monitor'], cables: ['k1'] })
  })

  it('Loeschung auf einem Geraet, Umbenennung auf dem anderen: beides bleibt', async () => {
    const api = apiMit(TOKEN)
    const start = plan([eq('A', 'Kamera'), eq('B', 'Mischer'), eq('C', 'Monitor')], [cab('k1', 'A', 'B')])
    const a0 = await pushToCloud(api, base, start)
    const laptop = { ...start, cloud: a0.binding, equipment: start.equipment.filter((e) => e.id !== 'C'), cables: [] }
    const ipad = { ...(await oeffnen(api, a0.binding.projectId)), equipment: [eq('A', 'Kamera'), eq('B', 'ATEM'), eq('C', 'Monitor')] }
    await pushToCloud(api, base, ipad)
    const r = await pushToCloud(api, base, laptop)
    expect(stand(r.merged!)).toEqual({ equipment: ['A:Kamera', 'B:ATEM'], cables: [] })
  })

  it('dasselbe Element auf beiden umbenannt: eine Seite gewinnt, beide sehen dasselbe', async () => {
    const api = apiMit(TOKEN)
    const a0 = await pushToCloud(api, base, plan([eq('A', 'Kamera')]))
    const ipad = { ...(await oeffnen(api, a0.binding.projectId)), equipment: [eq('A', 'Cam iPad')] }
    const laptop = { ...plan([eq('A', 'Cam Laptop')]), cloud: a0.binding }
    const ri1 = await pushToCloud(api, base, ipad)
    const rl = await pushToCloud(api, base, laptop)
    // Gleichzeitig am selben Feld: der Gewinner ist Zufall (Yjs, Client-Id), aber es
    // bleibt genau ein Element, und die Cloud traegt genau das zusammengefuehrte Ergebnis.
    const gemerged = stand(rl.merged!)
    expect(gemerged.equipment).toHaveLength(1)
    expect(['A:Cam iPad', 'A:Cam Laptop']).toContain(gemerged.equipment[0])
    expect(stand(projectFromCloud(base, await api.revision(base, ri1.binding.projectId, 'head')))).toEqual(gemerged)
  })

  it('falsches Token und fehlender Server sind benannte Fehler, kein Absturz', async () => {
    await expect(pushToCloud(apiMit('falsch'), base, plan([eq('A', 'x')]))).rejects.toMatchObject({ code: 'not-signed-in' })
    await expect(pushToCloud(apiMit(TOKEN), 'http://127.0.0.1:9', plan([eq('A', 'x')]))).rejects.toMatchObject({ code: 'offline' })
  })
})
