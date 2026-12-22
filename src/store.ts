import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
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

new IndexeddbPersistence(`loadboard-${room}`, doc) // local copy in the browser
export const provider = new HocuspocusProvider({
  url: import.meta.env.VITE_WS_URL || `ws://${location.hostname}:1234`,
  name: room,
  document: doc,
})

export const me = {
  name: `Guest ${Math.floor(Math.random() * 100)}`,
  color: `hsl(${Math.floor(Math.random() * 360)} 70% 40%)`,
}
provider.setAwarenessField('user', me)

// Only local changes are tracked, so undo never reverts other people's work.
export const LOCAL = 'local'
export const undo = new Y.UndoManager([yNodes, yEdges], { trackedOrigins: new Set([LOCAL]) })
export const change = (fn: () => void) => doc.transact(fn, LOCAL)
