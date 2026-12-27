// Home page with your boards and shared boards.

import { useEffect, useState } from 'react'
import { api, logout, session } from './store'
import UserMenu from './UserMenu'

type Board = { id: string; title: string | null; mine: number }

export default function Home() {
  const [boards, setBoards] = useState<Board[]>()
  const [error, setError] = useState('')
  const load = () =>
    api('boards')
      .then(setBoards)
      .catch((e) =>
        e.status === 401
          ? logout()
          : setError('Could not load your boards. Is the server running?'),
      )
  useEffect(() => {
    load()
  }, [])

  const rename = (b: Board) => {
    const title = prompt('Board name', b.title || '')
    if (title !== null)
      api(`boards/${b.id}/title`, { title })
        .then(load)
        .catch((e) => setError(e.message))
  }
  const remove = (b: Board) => {
    const action = b.mine ? 'delete' : 'leave'
    const question = b.mine
      ? 'Delete this board for everyone? This cannot be undone.'
      : 'Remove this board from your list?'
    if (confirm(question))
      api(`boards/${b.id}/${action}`, {})
        .then(load)
        .catch((e) => setError(e.message))
  }
  const section = (heading: string, list: Board[], empty: string) => (
    <section>
      <h2>{heading}</h2>
      {list.length === 0 && <p>{empty}</p>}
      <div className="cards">
        {list.map((b) => (
          <div key={b.id} className="card">
            <a href={`#${b.id}`}>{b.title || `Untitled ${b.id.slice(0, 6)}`}</a>
            <div className="actions">
              {!!b.mine && <button onClick={() => rename(b)}>Rename</button>}
              <button className="danger" onClick={() => remove(b)}>
                {b.mine ? 'Delete' : 'Remove'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )

  return (
    <div className="home">
      <nav>
        <a className="brand" href="#">
          Netjam
        </a>
        <span className="spacer" />
        <UserMenu />
      </nav>
      <div className="content">
        <h1>Hello, {session.name}!</h1>
        <p>Design your system and avoid network traffic jams.</p>
        <button
          className="primary"
          onClick={() => {
            location.hash = crypto.randomUUID()
          }}
        >
          + New board
        </button>
        <p role="alert">{error}</p>
        {boards && (
          <>
            {section(
              'Your boards',
              boards.filter((b) => b.mine),
              'No boards yet. Create your first one.',
            )}
            {section(
              'Shared with you',
              boards.filter((b) => !b.mine),
              'Nothing has been shared with you yet.',
            )}
          </>
        )}
      </div>
    </div>
  )
}
