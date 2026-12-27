// Settings panel of the selected block.

import type { Node } from '@xyflow/react'
import { params } from './sim'
import { yNodes, change, setProp } from './store'

export default function Inspector({ node }: { node: Node }) {
  const p = params(node)
  const set = (patch: object) => {
    const current = yNodes.get(node.id)
    if (current)
      change(() => Object.entries(patch).forEach(([k, v]) => setProp(node.id, k, v)))
  }
  const num = (label: string, key: 'capacity' | 'latency' | 'hitRate', max?: number) => (
    <label>
      {label}
      <input
        type="number"
        min={0}
        max={max}
        value={p[key]}
        onChange={(e) =>
          set({ [key]: Math.min(Math.max(Number(e.target.value), 0), max ?? 1e9) })
        }
      />
    </label>
  )
  if (p.kind === 'Client')
    return (
      <aside>
        <strong>{String(node.data.label)}</strong>
        <label>
          Traffic: {p.traffic} req/s
          <input
            type="range"
            min={0}
            max={5000}
            step={50}
            value={p.traffic}
            onChange={(e) => set({ traffic: Number(e.target.value) })}
          />
        </label>
      </aside>
    )
  return (
    <aside>
      <strong>{String(node.data.label)}</strong>
      {num('Capacity (req/s)', 'capacity')}
      {num('Latency (ms)', 'latency')}
      {p.kind === 'Cache' && num('Hit rate (%)', 'hitRate', 100)}
    </aside>
  )
}
