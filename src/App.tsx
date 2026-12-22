import { useEffect, useRef, useState } from 'react'
import { ReactFlow, Background, Controls, applyNodeChanges, applyEdgeChanges, type ReactFlowInstance,
  type Node, type Edge, type NodeChange, type EdgeChange, type Connection } from '@xyflow/react'
import { yNodes, yEdges, undo, change, provider, session } from './store'
import Panel, { useRole } from './Panel'
import Auth from './Auth'
import Cursors from './Cursors'

const BLOCKS = ['Client', 'Server', 'Database', 'Cache', 'Queue']

// Takes data from Yjs but keeps local-only state (selection, size).
function merge<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const old = new Map(prev.map(x => [x.id, x]))
  return next.map(x => ({ ...old.get(x.id), ...x }))
}

export default function App() {
  return session.token ? <Board /> : <Auth />
}

function Board() {
  const role = useRole()
  const canEdit = role === 'owner' || role === 'editor'
  const [nodes, setNodes] = useState<Node[]>([])
  const [edges, setEdges] = useState<Edge[]>([])

  const flow = useRef<ReactFlowInstance | null>(null)

  const moveCursor = (e: React.PointerEvent) => {
    const point = flow.current?.screenToFlowPosition({ x: e.clientX, y: e.clientY }, { snapToGrid: false })
    if (point) provider.setAwarenessField('cursor', point)
  }

  useEffect(() => {
    const syncN = () => setNodes(p => merge(p, [...yNodes.values()]))
    const syncE = () => setEdges(p => merge(p, [...yEdges.values()]))
    syncN(); syncE()
    yNodes.observe(syncN); yEdges.observe(syncE)
    return () => { yNodes.unobserve(syncN); yEdges.unobserve(syncE) }
  }, [])

  const add = (label: string) => change(() => {
    const id = crypto.randomUUID(), n = yNodes.size
    yNodes.set(id, { id, position: { x: 80 + (n % 5) * 180, y: 80 + Math.floor(n / 5) * 100 }, data: { label } })
  })

  const onNodesChange = (changes: NodeChange[]) => {
    setNodes(p => applyNodeChanges(changes, p))
    if (canEdit) change(() => changes.forEach(c => {
      if (c.type === 'remove') yNodes.delete(c.id)
      if (c.type === 'position' && c.position) {
        const node = yNodes.get(c.id)
        if (node) yNodes.set(c.id, { ...node, position: c.position })
      }
    }))
  }

  const onEdgesChange = (changes: EdgeChange[]) => {
    setEdges(p => applyEdgeChanges(changes, p))
    if (canEdit) change(() => changes.forEach(c => { if (c.type === 'remove') yEdges.delete(c.id) }))
  }

  const onConnect = (c: Connection) => change(() => {
    const id = `${c.source}-${c.target}`
    yEdges.set(id, { id, source: c.source, target: c.target })
  })

  const rename = (_: unknown, node: Node) => {
    if (!canEdit) return
    const label = prompt('Block name', String(node.data.label))?.trim()
    const current = yNodes.get(node.id)
    if (label && current) change(() => yNodes.set(node.id, { ...current, data: { label } }))
  }

  return (
    <main>
      <nav>
        {canEdit && <>
        {BLOCKS.map(b => <button key={b} onClick={() => add(b)}>Add {b}</button>)}
        <button onClick={() => undo.undo()}>Undo</button>
        <button onClick={() => undo.redo()}>Redo</button>
        </>}
        <Panel role={role} />
      </nav>
      <div className="board" onPointerMove={moveCursor}
        onPointerLeave={() => provider.setAwarenessField('cursor', null)}>
        <ReactFlow onInit={i => { flow.current = i }} nodes={nodes} edges={edges} onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeDoubleClick={rename} zoomOnDoubleClick={false}
          onEdgeDoubleClick={(_, edge) => canEdit && change(() => yEdges.delete(edge.id))}
          nodesDraggable={canEdit} nodesConnectable={canEdit}
          deleteKeyCode={canEdit ? ['Delete', 'Backspace'] : null}>
          <Background /><Controls /><Cursors />
        </ReactFlow>
      </div>
    </main>
  )
}
