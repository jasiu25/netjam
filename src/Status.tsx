// Connection and sync indicator.

import { useEffect, useState } from 'react'
import { online, provider } from './store'

export default function Status() {
  const [text, setText] = useState('Connecting…')
  useEffect(() => {
    const timer = setInterval(
      () =>
        setText(
          !online ? 'Offline' : provider.unsyncedChanges > 0 ? 'Saving…' : 'Synced',
        ),
      500,
    )
    return () => clearInterval(timer)
  }, [])
  return <span className={`status ${text === 'Synced' ? 'good' : ''}`}>● {text}</span>
}
