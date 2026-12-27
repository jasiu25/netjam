// Main component: routing between screens and the board editor.

import { useEffect, useRef, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  applyNodeChanges,
  applyEdgeChanges,
  type ReactFlowInstance,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange,
  type Connection,
} from '@xyflow/react'
import {
  yNodes,
  yEdges,
  undo,
  change,
  provider,
  session,
  yProps,
  setProp,
  readNodes,
  room,
} from './store'
import Panel, { useRole } from './Panel'
import Auth from './Auth'
import { simulate, params } from './sim'
import Home from './Home'
import Status from './Status'
import Inspector from './Inspector'
import Cursors from './Cursors'

const BLOCKS = ['Client', 'Server', 'Database', 'Cache', 'Queue']

// Takes data from Yjs but keeps local-only state (selection, size).
// Keeps local-only state when shared data changes
function merge<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const old = new Map(prev.map((x) => [x.id, x]))
  return next.map((x) => ({ ...old.get(x.id), ...x }))
}

export default function App() {
  if (!session.token) return <Auth />
  return room ? <Board /> : <Home />
}

// The board editor
function Board() {
  const role = useRole()
  const canEdit = role === 'owner' || role === 'editor'
  const [nodes, setNodes] = useState<Node[]>([])
  const [edges, setEdges] = useState<Edge[]>([])

  // Simulation settings are local, so viewers can experiment too.
  const [running, setRunning] = useState(false)
  const sim = running ? simulate(nodes, edges) : null
  const picked = nodes.filter((n) => n.selected)
  const selected = picked.length === 1 ? picked[0] : undefined

  // Ctrl+A (Cmd+A on macOS) selects everything on the board.
  // Mirror the shared Yjs document into React state
  useEffect(() => {
    const selectAll = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select, dialog')
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a' || typing) return
      e.preventDefault()
      setNodes((p) => p.map((n) => ({ ...n, selected: true })))
      setEdges((p) => p.map((x) => ({ ...x, selected: true })))
    }
    window.addEventListener('keydown', selectAll)
    return () => window.removeEventListener('keydown', selectAll)
  }, [])

  // Queue backlog builds up (and drains) every second while running.
  const [backlog, setBacklog] = useState<Record<string, number>>({})
  const latest = useRef(sim)
  latest.current = sim
  useEffect(() => {
    if (!running) return setBacklog({})
    const timer = setInterval(
      () =>
        setBacklog((old) =>
          Object.fromEntries(
            nodes
              .map((n) => [n.id, n.id])
              .map(([id]) => {
                const s = latest.current?.stats[id]
                const capacity = s && s.load > 0 ? s.incoming / s.load : 0
                return [id, Math.max(0, (old[id] || 0) + (s ? s.incoming - capacity : 0))]
              }),
          ),
        ),
      1000,
    )
    return () => clearInterval(timer)
  }, [running, nodes.length])

  const styled = nodes.map((n) => ({
    ...n,
    className: `kind-${params(n).kind}`,
    type: params(n).kind === 'Client' ? 'input' : 'default',
  }))
  const shownNodes = !sim
    ? styled
    : styled.map((n) => {
        const s = sim.stats[n.id]
        if (!s) return n
        const state = s.load > 1 ? 'over' : s.load > 0.7 ? 'busy' : 'ok'
        return {
          ...n,
          className: `${n.className} ${state}`,
          data: {
            ...n.data,
            label: (
              <>
                <b>{String(n.data.label)}</b>
                <div>
                  {Math.round(s.incoming)} req/s
                  {s.load > 0 &&
                    `, ${Number.isFinite(s.load) ? Math.round(s.load * 100) + '%' : 'no capacity'}`}
                </div>
                {n.data.kind === 'Queue' && backlog[n.id] > 0 && (
                  <div>{Math.round(backlog[n.id])} waiting</div>
                )}
                {s.excess > 0 && (
                  <div>
                    {Math.round(s.excess)}/s{' '}
                    {n.data.kind === 'Queue' ? 'piling up' : 'dropped'}
                  </div>
                )}
              </>
            ),
          },
        }
      })
  const shownEdges = !sim
    ? edges
    : edges.map((e) => ({
        ...e,
        animated: (sim.flow[e.id] || 0) > 0,
        label: `${Math.round(sim.flow[e.id] || 0)}/s`,
      }))

  const flow = useRef<ReactFlowInstance | null>(null)

  // Share our cursor position with others
  const moveCursor = (e: React.PointerEvent) => {
    const point = flow.current?.screenToFlowPosition(
      { x: e.clientX, y: e.clientY },
      { snapToGrid: false },
    )
    if (point) provider.setAwarenessField('cursor', point)
  }

  useEffect(() => {
    const syncN = () => setNodes((p) => merge(p, readNodes()))
    const syncE = () => setEdges((p) => merge(p, [...yEdges.values()]))
    syncN()
    syncE()
    yNodes.observe(syncN)
    yProps.observe(syncN)
    yEdges.observe(syncE)
    return () => {
      yNodes.unobserve(syncN)
      yProps.unobserve(syncN)
      yEdges.unobserve(syncE)
    }
  }, [])

  const center = (n: number) => {
    const box = document.querySelector('.board')!.getBoundingClientRect()
    const p = flow.current!.screenToFlowPosition({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    })
    return { x: p.x - 75 + (n % 5) * 20, y: p.y - 20 + (n % 5) * 20 }
  }

  // Rejects connections that would create a loop.
  const noLoop = (c: { source: string; target: string }) => {
    const reaches = (from: string, seen = new Set<string>()): boolean =>
      from === c.source ||
      (!seen.has(from) &&
        !!seen.add(from) &&
        edges.some((e) => e.source === from && reaches(e.target, seen)))
    return !reaches(c.target)
  }

  const add = (label: string, position?: { x: number; y: number }) =>
    canEdit &&
    change(() => {
      const id = crypto.randomUUID(),
        n = yNodes.size
      yNodes.set(id, {
        id,
        position: position || center(n),
        data: { label, kind: label },
      })
    })

  // Write local changes back to the shared document
  const onNodesChange = (changes: NodeChange[]) => {
    setNodes((p) => applyNodeChanges(changes, p))
    if (canEdit)
      change(() =>
        changes.forEach((c) => {
          if (c.type === 'remove') yNodes.delete(c.id)
          if (c.type === 'position' && c.position) {
            if (yNodes.has(c.id)) setProp(c.id, 'position', c.position)
          }
        }),
      )
  }

  const onEdgesChange = (changes: EdgeChange[]) => {
    setEdges((p) => applyEdgeChanges(changes, p))
    if (canEdit)
      change(() =>
        changes.forEach((c) => {
          if (c.type === 'remove') yEdges.delete(c.id)
        }),
      )
  }

  const onConnect = (c: Connection) =>
    change(() => {
      const id = `${c.source}-${c.target}`
      yEdges.set(id, { id, source: c.source, target: c.target })
    })

  // Drag and drop from the block palette
  const drop = (e: React.DragEvent) => {
    e.preventDefault()
    const block = e.dataTransfer.getData('application/block')
    const point = flow.current?.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    if (BLOCKS.includes(block) && point) add(block, point)
  }

  const rename = (_: unknown, node: Node) => {
    if (!canEdit) return
    const current = yNodes.get(node.id)
    if (!current) return
    const label = prompt(
      'Block name',
      String(
        node.data.label && typeof node.data.label === 'string'
          ? node.data.label
          : readNodes().find((n) => n.id === node.id)?.data.label,
      ),
    )?.trim()
    if (label) change(() => setProp(node.id, 'label', label))
  }

  return (
    <main>
      {/* Top toolbar */}
      <nav>
        <a className="brand" href="#">
          Netjam
        </a>
        <a className="back" href="#">
          ← My boards
        </a>
        {canEdit && (
          <>
            <button onClick={() => undo.undo()}>Undo</button>
            <button onClick={() => undo.redo()}>Redo</button>
          </>
        )}
        <button className="primary" onClick={() => setRunning(!running)}>
          {running ? '■ Stop' : '▶ Run simulation'}
        </button>
        {sim && <span className="info">Avg latency: {Math.round(sim.latency)} ms</span>}
        {sim && sim.dropped > 0 && (
          <span className="info">Dropped: {Math.round(sim.dropped)} req/s</span>
        )}
        <Status />
        {sim?.hasCycle && <span className="info">Loops are not simulated.</span>}
        {sim && !nodes.some((n) => params(n).kind === 'Client') && (
          <span className="info">Add a Client block to send traffic.</span>
        )}
        <span className="spacer" />
        <Panel role={role} />
      </nav>
      <div className="workspace">
        {canEdit && (
          <div className="palette">
            <p>Drag onto the board</p>
            {BLOCKS.map((b) => (
              <button
                key={b}
                className={`kind-${b}`}
                draggable
                onClick={() => add(b)}
                onDragStart={(e) => e.dataTransfer.setData('application/block', b)}
              >
                {b}
              </button>
            ))}
          </div>
        )}
        <div
          className="board"
          onDrop={drop}
          onDragOver={(e) => e.preventDefault()}
          onPointerMove={moveCursor}
          onPointerLeave={() => provider.setAwarenessField('cursor', null)}
        >
          {/* The canvas */}
          <ReactFlow
            colorMode="dark"
            onInit={(i) => {
              flow.current = i as unknown as ReactFlowInstance
            }}
            nodes={shownNodes}
            edges={shownEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={noLoop}
            onNodeDoubleClick={rename}
            zoomOnDoubleClick={false}
            onEdgeDoubleClick={(_, edge) =>
              canEdit && change(() => yEdges.delete(edge.id))
            }
            nodesDraggable={canEdit}
            nodesConnectable={canEdit}
            deleteKeyCode={canEdit ? ['Delete', 'Backspace'] : null}
          >
            <Background />
            <Controls />
            <Cursors />
          </ReactFlow>
          {canEdit && selected && <Inspector node={selected} />}
        </div>
      </div>
    </main>
  )
}
