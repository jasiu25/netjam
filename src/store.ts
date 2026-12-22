import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import type { Node, Edge } from '@xyflow/react'

// Cały stan tablicy żyje w dokumencie Yjs (w etapie 2 będzie synchronizowany).
export const doc = new Y.Doc()
export const yNodes = doc.getMap<Node>('nodes')
export const yEdges = doc.getMap<Edge>('edges')
new IndexeddbPersistence('tablica', doc) // zapis w przeglądarce

export const LOCAL = 'local'
export const undo = new Y.UndoManager([yNodes, yEdges], { trackedOrigins: new Set([LOCAL]) })
export const change = (fn: () => void) => doc.transact(fn, LOCAL)
