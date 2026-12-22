import { useState } from 'react'
import { api } from './store'

export default function Auth() {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const submit = async (action: 'login' | 'register') => {
    try {
      localStorage.setItem('session', JSON.stringify(await api(action, { name, password })))
      location.reload()
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="auth">
      <h1>Chokepoint</h1>
      <input placeholder="Username" value={name} onChange={e => setName(e.target.value)} />
      <input placeholder="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} />
      <button onClick={() => submit('login')}>Log in</button>
      <button onClick={() => submit('register')}>Create account</button>
      <p role="alert">{error}</p>
    </div>
  )
}
