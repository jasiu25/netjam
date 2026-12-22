import { useRef, useState } from 'react'
import { api } from './store'

export default function Account() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState('')
  return <>
    <button onClick={() => dialog.current?.showModal()}>Password</button>
    <dialog ref={dialog}>
      <form onSubmit={async e => {
        e.preventDefault()
        const form = e.currentTarget
        try {
          await api('password', Object.fromEntries(new FormData(form)))
          form.reset()
          setMessage('Password changed')
        } catch (error) { setMessage((error as Error).message) }
      }}>
        <input name="old" type="password" placeholder="Current password" required />
        <input name="password" type="password" placeholder="New password" minLength={8} required />
        <button>Change password</button>
        <button type="button" onClick={() => dialog.current?.close()}>Close</button>
      </form>
      <p role="status">{message}</p>
    </dialog>
  </>
}
