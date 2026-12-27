// Traffic simulation. Pure functions, no UI code.

import type { Node, Edge } from '@xyflow/react'

// capacity: requests/s, latency: ms, hitRate: % of requests a cache answers itself
export type Params = {
  kind: string
  capacity: number
  latency: number
  hitRate: number
  traffic: number
}

const DEFAULTS: Record<string, [number, number]> = {
  Client: [0, 0],
  Server: [500, 20],
  Database: [200, 30],
  Cache: [5000, 2],
  Queue: [1000, 10],
}

// Block settings with defaults filled in
export function params(node: Node): Params {
  const d = node.data as Partial<Params> & { label?: string }
  const kind = d.kind || (String(d.label) in DEFAULTS ? String(d.label) : 'Server')
  const [capacity, latency] = DEFAULTS[kind]
  return {
    kind,
    capacity: d.capacity ?? capacity,
    latency: d.latency ?? latency,
    hitRate: d.hitRate ?? 80,
    traffic: d.traffic ?? 300,
  }
}

export type Stat = { incoming: number; load: number; excess: number; latency: number }

// A deliberately simple model: traffic splits evenly between outgoing connections.
export function simulate(nodes: Node[], edges: Edge[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const valid = edges.filter((e) => byId.has(e.source) && byId.has(e.target))
  const out = (id: string) => valid.filter((e) => e.source === id)

  // Topological order; nodes caught in a cycle are left out.
  const waiting = new Map(
    nodes.map((n) => [n.id, valid.filter((e) => e.target === n.id).length]),
  )
  const order = nodes.filter((n) => !waiting.get(n.id)).map((n) => n.id)
  for (let i = 0; i < order.length; i++)
    for (const e of out(order[i])) {
      waiting.set(e.target, waiting.get(e.target)! - 1)
      if (!waiting.get(e.target)) order.push(e.target)
    }

  const incoming = new Map<string, number>()
  const flow: Record<string, number> = {}
  const stats: Record<string, Stat> = {}
  const share: Record<string, number> = {}

  for (const id of order) {
    const p = params(byId.get(id)!)
    const client = p.kind === 'Client'
    const rps = client ? p.traffic : incoming.get(id) || 0
    const served = client ? rps : Math.min(rps, p.capacity)
    const load = client ? 0 : p.capacity > 0 ? rps / p.capacity : rps > 0 ? Infinity : 0
    // Cache-aside: a cache gets every lookup, other targets only get the misses.
    const next = out(id)
    const cache = next.find((e) => params(byId.get(e.target)!).kind === 'Cache')
    const others = next.filter((e) => e !== cache)
    const miss = p.kind === 'Cache' ? 1 - p.hitRate / 100 : 1
    const cacheMiss = cache ? 1 - params(byId.get(cache.target)!).hitRate / 100 : 1
    for (const e of next) {
      share[e.id] = e === cache ? miss : (miss * cacheMiss) / others.length
      flow[e.id] = served * share[e.id]
      incoming.set(e.target, (incoming.get(e.target) || 0) + flow[e.id])
    }
    // Latency grows as a block gets closer to its limit.
    stats[id] = {
      incoming: rps,
      load,
      excess: rps - served,
      latency: p.latency / (1 - Math.min(load, 0.95)),
    }
  }

  // Add downstream latency, walking from the end of the graph.
  const total: Record<string, number> = {}
  for (const id of [...order].reverse()) {
    const next = out(id).filter((e) => e.target in total)
    const below = next.reduce((sum, e) => sum + share[e.id] * total[e.target], 0)
    total[id] = stats[id].latency + below
  }
  const starts = nodes.filter((n) => params(n).kind === 'Client' && n.id in total)
  const latency = starts.reduce((s, n) => s + total[n.id], 0) / (starts.length || 1)

  const dropped = nodes.reduce(
    (sum, n) => sum + (params(n).kind === 'Queue' ? 0 : stats[n.id]?.excess || 0),
    0,
  )

  return { dropped, stats, flow, latency, hasCycle: order.length < nodes.length }
}
