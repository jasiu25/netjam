// Dropdown under the user name.

import { useEffect, useRef } from 'react'
import { logout, session } from './store'
import Account from './Account'

export default function UserMenu() {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menu.current && !menu.current.contains(e.target as globalThis.Node))
        menu.current.open = false
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])
  return (
    <details className="user" ref={menu}>
      <summary>
        <span className="avatar">{session.name?.[0].toUpperCase()}</span>
        {session.name} ▾
      </summary>
      <div className="menu">
        <Account />
        <button onClick={logout}>Log out</button>
      </div>
    </details>
  )
}
