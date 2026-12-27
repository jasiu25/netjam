// Board actions in the toolbar, shown according to the user role.

import { useEffect, useState } from 'react'
import { api, room, logout, provider } from './store'
import History from './History'

import Share from './Share'
import UserMenu from './UserMenu'

export function useRole() {
  const [role, setRole] = useState('')
  useEffect(() => {
    const load = () =>
      api(`boards/${room}`)
        .then((r) => setRole(r.role))
        .catch((e) =>
          e.message === 'Please log in' ? logout() : e.status === 403 && setRole('none'),
        )
    load()
    provider.on('authenticated', load)
    provider.on('authenticationFailed', load)
    return () => {
      provider.off('authenticated', load)
      provider.off('authenticationFailed', load)
    }
  }, [])
  return role
}

export default function Panel({ role }: { role: string }) {
  return (
    <>
      {role === 'none' && <strong>No access. Ask the owner to share this board.</strong>}
      {role === 'owner' && <Share />}
      {(role === 'owner' || role === 'editor') && <History />}
      <UserMenu />
    </>
  )
}
