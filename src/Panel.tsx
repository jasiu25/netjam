import { useEffect, useState } from 'react'
import * as Y from 'yjs'
import { api, room, logout, provider, yNodes, yEdges, yProps, change } from './store'

import Share from './Share'
import Account from './Account'

type Version = { created: number; state: string }

export function useRole() {
  const [role, setRole] = useState('')
  useEffect(() => {
    const load = () => api(`boards/${room}`).then(r => setRole(r.role))
      .catch(e => e.message === 'Please log in' ? logout() : e.status === 403 && setRole('none'))
    load()
    provider.on('authenticated', load)
    provider.on('authenticationFailed', load)
    return () => { provider.off('authenticated', load); provider.off('authenticationFailed', load) }
  }, [])
  return role
}

export default function Panel({ role }: { role: string }) {
  const [versions, setVersions] = useState<Version[]>([])
  const fail = (e: Error) => alert(e.message)

  const history = () => api(`boards/${room}/versions`).then(setVersions).catch(fail)

  // Restoring is a normal edit, so it syncs to everyone and can be undone.
  const restore = (v: Version) => {
    if (!confirm(`Replace the board with the version from ${new Date(v.created).toLocaleString()}? You can undo it.`)) return
    const old = new Y.Doc()
    Y.applyUpdate(old, Uint8Array.from(atob(v.state), c => c.charCodeAt(0)))
    change(() => {
      for (const [from, to] of [[old.getMap('nodes'), yNodes], [old.getMap('edges'), yEdges], [old.getMap('props'), yProps]] as Y.Map<any>[][]) {
        to.clear()
        from.forEach((value, key) => to.set(key, value))
      }
    })
  }

  return <>
    {role === 'none' && <strong>No access. Ask the owner to share this board.</strong>}
    {role === 'owner' && <Share />}
    {(role === 'owner' || role === 'editor') && <>
      <button onClick={() => api(`boards/${room}/versions`, {}).then(history).catch(fail)}>Save version</button>
      <button onClick={history}>History</button>
      {versions.length > 0 && (
        <select value="" onChange={e => { const v = versions[Number(e.target.value)]; if (v) restore(v); setVersions([]) }}>
          <option value="">Restore a version…</option>
          {versions.map((v, i) => <option key={i} value={i}>{new Date(v.created).toLocaleString()}</option>)}
        </select>
      )}
    </>}
    <button onClick={() => { location.hash = crypto.randomUUID() }}>New board</button>
    <Account />
    <button onClick={logout}>Log out</button>
  </>
}
