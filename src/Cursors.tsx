import { useEffect, useState } from 'react'
import { ViewportPortal } from '@xyflow/react'
import { provider } from './store'

type Peer = { id: number; name: string; color: string; x: number; y: number }

export default function Cursors() {
  const [peers, setPeers] = useState<Peer[]>([])

  useEffect(() => {
    const awareness = provider.awareness!
    const update = () => setPeers([...awareness.getStates()]
      .filter(([id, s]) => id !== awareness.clientID && s.user && s.cursor)
      .map(([id, s]) => ({ id, ...s.user, ...s.cursor })))
    awareness.on('change', update)
    update()
    return () => awareness.off('change', update)
  }, [])

  // Positions are in board coordinates, so pan and zoom don't matter.
  return (
    <ViewportPortal>
      {peers.map(p => (
        <div key={p.id} className="cursor" style={{ transform: `translate(${p.x}px, ${p.y}px)`, color: p.color }}>
          ▲ {p.name}
        </div>
      ))}
    </ViewportPortal>
  )
}
