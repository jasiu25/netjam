import { useEffect, useState } from 'react'
import { ReactFlow, Background, Controls, applyNodeChanges, applyEdgeChanges,
  type Node, type Edge, type NodeChange, type EdgeChange, type Connection } from '@xyflow/react'
import { yNodes, yEdges, undo, change } from './store'

const BLOCKS = ['Klient', 'Serwer', 'Baza danych', 'Cache', 'Kolejka']

// Bierze dane z Yjs, zachowując lokalne rzeczy (zaznaczenie, rozmiar).
function merge<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const old = new Map(prev.map(x => [x.id, x]))
  return next.map(x => ({ ...old.get(x.id), ...x }))
}

export default function App() {
  const [nodes, setNodes] = useState<Node[]>([])
  const [edges, setEdges] = useState<Edge[]>([])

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
    change(() => changes.forEach(c => {
      if (c.type === 'remove') yNodes.delete(c.id)
      if (c.type === 'position' && c.position) {
        const node = yNodes.get(c.id)
        if (node) yNodes.set(c.id, { ...node, position: c.position })
      }
    }))
  }

  const onEdgesChange = (changes: EdgeChange[]) => {
    setEdges(p => applyEdgeChanges(changes, p))
    change(() => changes.forEach(c => { if (c.type === 'remove') yEdges.delete(c.id) }))
  }

  const onConnect = (c: Connection) => change(() => {
    const id = `${c.source}-${c.target}`
    yEdges.set(id, { id, source: c.source, target: c.target })
  })

  const rename = (_: unknown, node: Node) => {
    const label = prompt('Nazwa klocka', String(node.data.label))?.trim()
    const current = yNodes.get(node.id)
    if (label && current) change(() => yNodes.set(node.id, { ...current, data: { label } }))
  }

  return (
    <main>
      <nav>
        {BLOCKS.map(b => <button key={b} onClick={() => add(b)}>Dodaj: {b}</button>)}
        <button onClick={() => undo.undo()}>Cofnij</button>
        <button onClick={() => undo.redo()}>Ponów</button>
      </nav>
      <div className="board">
        <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeDoubleClick={rename}
          deleteKeyCode={['Delete', 'Backspace']}>
          <Background /><Controls />
        </ReactFlow>
      </div>
    </main>
  )
}
