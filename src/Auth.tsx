// Login and registration screen.

import { useState } from 'react'
import { api } from './store'

export default function Auth() {
  const [register, setRegister] = useState(false)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const { name, password, repeat } = Object.fromEntries(new FormData(e.currentTarget))
    if (register && password !== repeat) return setError('Passwords do not match')
    setBusy(true)
    try {
      localStorage.setItem(
        'session',
        JSON.stringify(await api(register ? 'register' : 'login', { name, password })),
      )
      location.reload()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  const type = show ? 'text' : 'password'

  return (
    <div className="auth">
      <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
      <p>
        {register
          ? 'Join Netjam and avoid network traffic jams.'
          : 'Netjam: avoid network traffic jams.'}
      </p>
      <form onSubmit={submit}>
        <label>
          Username
          <input
            name="name"
            autoComplete="username"
            required
            minLength={3}
            maxLength={20}
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type={type}
            required
            minLength={8}
            autoComplete={register ? 'new-password' : 'current-password'}
          />
        </label>
        {register && (
          <label>
            Repeat password
            <input name="repeat" type={type} autoComplete="new-password" required />
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={show} onChange={() => setShow(!show)} /> Show
          password
        </label>
        <p role="alert">{error}</p>
        <button className="primary" disabled={busy}>
          {register ? 'Sign up' : 'Log in'}
        </button>
      </form>
      <p>
        {register ? 'Already have an account?' : 'New here?'}{' '}
        <button
          className="link"
          onClick={() => {
            setRegister(!register)
            setError('')
          }}
        >
          {register ? 'Log in' : 'Create account'}
        </button>
      </p>
    </div>
  )
}
