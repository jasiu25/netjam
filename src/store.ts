// Shared state: connection, Yjs document, session and API helper.

import * as Y from 'yjs'
import { HocuspocusProvider } from '@hocuspocus/provider'
import type { Node, Edge } from '@xyflow/react'

// The room id lives in the URL hash, so sharing the link shares the board.
const room = location.hash.slice(1) // empty on the home page
window.addEventListener('hashchange', () => location.reload())

// The whole board state lives in a Yjs document.
// Board content
export const doc = new Y.Doc()
export const yNodes = doc.getMap<Node>('nodes')
export const yEdges = doc.getMap<Edge>('edges')

const WS = import.meta.env.VITE_WS_URL || `ws://${location.hostname}:1234`

// Logged-in user, kept in the browser
export const session: { token?: string; name?: string } = JSON.parse(
  localStorage.getItem('session') || '{}',
)

// Calls the HTTP API of the sync server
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
export const logout = async () => {
  await api('logout', {}).catch(() => {})
  localStorage.removeItem('session')
  location.reload()
}

export { room }
export const provider = (
  room && session.token
    ? new HocuspocusProvider({
        url: WS,
        token: session.token || 'none',
        name: room,
        document: doc,
      })
    : null
) as HocuspocusProvider // only board views use it

export const me = {
  name: session.name || 'Guest',
  // bright colors that stand out on the dark board
  color: ['#ffd43b', '#4ade80', '#38bdf8', '#ff7ab6', '#ff9f43', '#c4a1ff'][
    Math.floor(Math.random() * 6)
  ],
}
provider?.setAwarenessField('user', me)

// Only local changes are tracked, so undo never reverts other people's work.
// Each editable field has its own key, so concurrent edits don't overwrite each other.
export const yProps = doc.getMap<any>('props')
export const setProp = (id: string, key: string, value: unknown) =>
  yProps.set(`${id}|${key}`, value)
export const readNodes = (): Node[] =>
  [...yNodes.values()].map((n) => {
    const node: any = { ...n, data: { ...n.data } }
    for (const key of [
      'position',
      'label',
      'capacity',
      'latency',
      'hitRate',
      'traffic',
    ]) {
      const value = yProps.get(`${n.id}|${key}`)
      if (value !== undefined) (key === 'position' ? node : node.data)[key] = value
    }
    return node
  })

export let online = false
provider?.on('status', (e: { status: string }) => {
  online = e.status === 'connected'
})
window.addEventListener('beforeunload', (e) => {
  if (provider?.unsyncedChanges > 0) e.preventDefault()
})

export const LOCAL = 'local'
export const undo = new Y.UndoManager([yNodes, yEdges, yProps], {
  trackedOrigins: new Set([LOCAL]),
})
export const change = (fn: () => void) => doc.transact(fn, LOCAL)
