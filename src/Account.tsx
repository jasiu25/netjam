// Change password dialog.

import { useRef, useState } from 'react'
import { api } from './store'

export default function Account() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState('')

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const { old, password, repeat } = Object.fromEntries(new FormData(form))
    if (password !== repeat) return setMessage('New passwords do not match')
    try {
      await api('password', { old, password })
      form.reset()
      setMessage('Password changed')
    } catch (error) {
      setMessage((error as Error).message)
    }
  }
  const field = (name: string, label: string, autoComplete: string) => (
    <label>
      {label}
      <input
        name={name}
        type="password"
        autoComplete={autoComplete}
        required
        minLength={name === 'old' ? undefined : 8}
      />
    </label>
  )

  return (
    <>
      <button
        onClick={() => {
          setMessage('')
          dialog.current?.showModal()
        }}
      >
        Change password
      </button>
      <dialog ref={dialog}>
        <h2>Change password</h2>
        <form className="stack" onSubmit={submit}>
          {field('old', 'Current password', 'current-password')}
          {field('password', 'New password', 'new-password')}
          {field('repeat', 'Repeat new password', 'new-password')}
          <p role="status">{message}</p>
          <div className="buttons">
            <button type="button" onClick={() => dialog.current?.close()}>
              Close
            </button>
            <button className="primary">Change password</button>
          </div>
        </form>
      </dialog>
    </>
  )
}
