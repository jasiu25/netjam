// Cursors of other people on the board.

import { useEffect, useState } from 'react'
import { ViewportPortal } from '@xyflow/react'
import { provider } from './store'

type Peer = { id: number; name: string; color: string; x: number; y: number }

export default function Cursors() {
  const [peers, setPeers] = useState<Peer[]>([])

  useEffect(() => {
    const awareness = provider.awareness!
    const update = () =>
      setPeers(
        [...awareness.getStates()]
          .filter(([id, s]) => id !== awareness.clientID && s.user && s.cursor)
          .map(([id, s]) => ({ id, ...s.user, ...s.cursor })),
      )
    awareness.on('change', update)
    update()
    return () => awareness.off('change', update)
  }, [])

  // Positions are in board coordinates, so pan and zoom don't matter.
  return (
    <ViewportPortal>
      {peers.map((p) => (
        <div
          key={p.id}
          className="cursor"
          style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
        >
          <svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true">
            <path
              d="M2 2 L2 18 L6.5 14 L9.5 20.5 L13 19 L10 12.5 L16.5 12 Z"
              fill={p.color}
              stroke="#fff"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span style={{ background: p.color }}>{p.name}</span>
        </div>
      ))}
    </ViewportPortal>
  )
}
