// Sharing dialog (owner only).

import { useRef, useState } from 'react'
import { api, room } from './store'

type Sharing = { link: string; members: { name: string; role: string }[] }

export default function Share() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [data, setData] = useState<Sharing>({ link: 'none', members: [] })
  const [name, setName] = useState('')
  const [role, setRole] = useState('viewer')
  const [error, setError] = useState('')

  const load = () => api(`boards/${room}/sharing`).then(setData)
  const send = (path: string, body: object) =>
    api(`boards/${room}/${path}`, body)
      .then(load)
      .then(() => {
        setError('')
        return true
      })
      .catch((e: Error) => {
        setError(e.message)
        return false
      })

  const roles = (
    <>
      <option value="viewer">Can view</option>
      <option value="editor">Can edit</option>
    </>
  )

  return (
    <>
      <button
        onClick={() => {
          setError('')
          load().catch((e) => setError(e.message))
          dialog.current?.showModal()
        }}
      >
        Share
      </button>
      <dialog ref={dialog}>
        <h2>Share board</h2>
        <label>
          Who can open it
          <select
            value={data.link === 'none' ? 'none' : 'link'}
            onChange={(e) =>
              send('access', { link: e.target.value === 'link' ? 'viewer' : 'none' })
            }
          >
            <option value="none">Only invited users</option>
            <option value="link">Anyone with the link</option>
          </select>
        </label>
        {data.link !== 'none' && (
          <label>
            People with the link
            <select
              value={data.link}
              onChange={(e) => send('access', { link: e.target.value })}
            >
              {roles}
            </select>
          </label>
        )}
        {data.link === 'none' && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (await send('members', { name, role })) setName('')
              }}
            >
              <input
                required
                placeholder="Username"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <select
                aria-label="Permission"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                {roles}
              </select>
              <button>Invite</button>
            </form>
            {data.members.map((m) => (
              <div key={m.name} className="row">
                <span>{m.name}</span>
                <select
                  aria-label={`Permission for ${m.name}`}
                  value={m.role}
                  onChange={(e) =>
                    send('members', { name: m.name, role: e.target.value })
                  }
                >
                  {roles}
                  <option value="none">Remove access</option>
                </select>
              </div>
            ))}
          </>
        )}
        <p role="alert">{error}</p>
        <button onClick={() => navigator.clipboard?.writeText(location.href)}>
          Copy link
        </button>{' '}
        <button onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </>
  )
}
