import * as Y from 'yjs'
import { HocuspocusProvider } from '@hocuspocus/provider'
import type { Node, Edge } from '@xyflow/react'

// The room id lives in the URL hash, so sharing the link shares the board.
let room = location.hash.slice(1)
if (!room) {
  room = crypto.randomUUID()
  history.replaceState(null, '', `#${room}`)
}
window.addEventListener('hashchange', () => location.reload())

// The whole board state lives in a Yjs document.
export const doc = new Y.Doc()
export const yNodes = doc.getMap<Node>('nodes')
export const yEdges = doc.getMap<Edge>('edges')

const WS = import.meta.env.VITE_WS_URL || `ws://${location.hostname}:1234`
export const session: { token?: string; name?: string } = JSON.parse(localStorage.getItem('session') || '{}')

export async function api(path: string, body?: object) {
  const res = await fetch(WS.replace(/^ws/, 'http').replace(/\/$/, '') + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${session.token}` },
    body: body && JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status })
  return data
}
export const logout = async () => { await api('logout', {}).catch(() => {}); localStorage.removeItem('session'); location.reload() }

export { room }
export const provider = new HocuspocusProvider({
  url: WS,
  token: session.token || 'none',
  name: room,
  document: doc,
})

export const me = {
  name: session.name || 'Guest',
  color: `hsl(${Math.floor(Math.random() * 360)} 70% 40%)`,
}
provider.setAwarenessField('user', me)

// Only local changes are tracked, so undo never reverts other people's work.
// Each editable field has its own key, so concurrent edits don't overwrite each other.
export const yProps = doc.getMap<any>('props')
export const setProp = (id: string, key: string, value: unknown) => yProps.set(`${id}|${key}`, value)
export const readNodes = (): Node[] => [...yNodes.values()].map(n => {
  const node: any = { ...n, data: { ...n.data } }
  for (const key of ['position', 'label', 'capacity', 'latency', 'hitRate', 'traffic']) {
    const value = yProps.get(`${n.id}|${key}`)
    if (value !== undefined) (key === 'position' ? node : node.data)[key] = value
  }
  return node
})

export let online = false
provider.on('status', (e: { status: string }) => { online = e.status === 'connected' })
window.addEventListener('beforeunload', e => { if (provider.unsyncedChanges > 0) e.preventDefault() })

export const LOCAL = 'local'
export const undo = new Y.UndoManager([yNodes, yEdges, yProps], { trackedOrigins: new Set([LOCAL]) })
export const change = (fn: () => void) => doc.transact(fn, LOCAL)
