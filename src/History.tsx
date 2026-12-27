// Saving, browsing and restoring board versions.

import { useRef, useState } from 'react'
import * as Y from 'yjs'
import { api, room, yNodes, yEdges, yProps, change } from './store'

type Version = { created: number; state: string }

const open = (v: Version) => {
  const doc = new Y.Doc()
  Y.applyUpdate(
    doc,
    Uint8Array.from(atob(v.state), (c) => c.charCodeAt(0)),
  )
  return doc
}

export default function History() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [versions, setVersions] = useState<Version[]>()
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const show = () => {
    setVersions(undefined)
    setError('')
    dialog.current?.showModal()
    api(`boards/${room}/versions`)
      .then(setVersions)
      .catch((e) => setError(e.message))
  }
  const save = () =>
    api(`boards/${room}/versions`, {})
      .then(() => {
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      })
      .catch((e) => alert(e.message))

  // Restoring is a normal edit, so it syncs to everyone and can be undone.
  const restore = (v: Version) => {
    const old = open(v)
    change(() => {
      for (const [from, to] of [
        [old.getMap('nodes'), yNodes],
        [old.getMap('edges'), yEdges],
        [old.getMap('props'), yProps],
      ] as Y.Map<any>[][]) {
        to.clear()
        from.forEach((value, key) => to.set(key, value))
      }
    })
    dialog.current?.close()
  }

  return (
    <>
      <button onClick={save}>{saved ? 'Saved ✓' : 'Save version'}</button>
      <button onClick={show}>History</button>
      <dialog ref={dialog}>
        <h2>Version history</h2>
        <p className="hint">Restoring can be reverted with Undo.</p>
        <p role="alert">{error}</p>
        {!versions && !error && <p>Loading…</p>}
        {versions?.length === 0 && <p>No versions yet.</p>}
        <div className="versions">
          {versions?.map((v, i) => {
            const doc = open(v)
            return (
              <div key={i} className="row">
                <span>
                  {new Date(v.created).toLocaleString()}
                  <small>
                    {doc.getMap('nodes').size} blocks, {doc.getMap('edges').size}{' '}
                    connections
                  </small>
                </span>
                <button onClick={() => restore(v)}>Restore</button>
              </div>
            )
          })}
        </div>
        <button onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </>
  )
}
