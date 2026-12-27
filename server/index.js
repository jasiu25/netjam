// Netjam server: accounts, permissions, board storage and real-time sync.

import { Server } from '@hocuspocus/server'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import * as Y from 'yjs'

// Database: SQLite file, created on first start
const db = new DatabaseSync(process.env.DB_PATH || 'loadboard.db')
db.exec(`
  CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, salt BLOB, hash BLOB);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT, expires INTEGER);
  CREATE TABLE IF NOT EXISTS boards(id TEXT PRIMARY KEY, state BLOB);
  CREATE TABLE IF NOT EXISTS members(board TEXT, user TEXT, role TEXT, PRIMARY KEY(board, user));
  CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY, board TEXT, state BLOB, created INTEGER);
`)
// Migration: who can open the board with just the link ('none', 'viewer', 'editor').
try {
  db.exec("ALTER TABLE boards ADD COLUMN link TEXT DEFAULT 'none'")
} catch {}
try {
  db.exec('ALTER TABLE boards ADD COLUMN title TEXT')
} catch {}
// Boards opened through a link, so they show up on the home page.
db.exec(
  'CREATE TABLE IF NOT EXISTS visits(board TEXT, user TEXT, PRIMARY KEY(board, user))',
)
// Ids of deleted boards, so an old link can't recreate them.
db.exec('CREATE TABLE IF NOT EXISTS deleted(id TEXT PRIMARY KEY)')

// Small helpers around prepared statements
const get = (sql, ...a) => db.prepare(sql).get(...a)
const all = (sql, ...a) => db.prepare(sql).all(...a)
const run = (sql, ...a) => db.prepare(sql).run(...a)
const sha = (t) => createHash('sha256').update(t).digest('hex')
const userFor = (token) =>
  get(
    'SELECT user FROM sessions WHERE token=? AND expires>?',
    sha(token || ''),
    Date.now(),
  )?.user

// The first person to open a new room becomes its owner.
// Returns the role of a user on a board, or undefined if there is no access
function roleFor(board, user) {
  if (get('SELECT 1 FROM deleted WHERE id=?', board)) return
  if (!get('SELECT 1 FROM boards WHERE id=?', board)) {
    if (
      get("SELECT COUNT(*) AS n FROM members WHERE user=? AND role='owner'", user).n >= 50
    )
      return
    run('INSERT INTO boards(id) VALUES(?)', board)
    run("INSERT INTO members VALUES(?,?,'owner')", board, user)
  }
  const member = get('SELECT role FROM members WHERE board=? AND user=?', board, user)
  const { link } = get('SELECT link FROM boards WHERE id=?', board)
  if (member?.role === 'owner' || link === 'none') return member?.role
  run('INSERT OR IGNORE INTO visits VALUES(?,?)', board, user)
  return link === 'editor' ? 'editor' : member?.role || 'viewer'
}

// Force everyone to reconnect so new permissions apply immediately.
function reconnect(board) {
  server.documents
    .get(board)
    ?.getConnections()
    .forEach((c) => c.webSocket.close())
}

// Stores a snapshot and keeps only the 50 newest
function addVersion(board, state) {
  if (!get('SELECT 1 FROM boards WHERE id=?', board)) return
  run('INSERT INTO versions(board,state,created) VALUES(?,?,?)', board, state, Date.now())
  run(
    'DELETE FROM versions WHERE board=? AND id NOT IN (SELECT id FROM versions WHERE board=? ORDER BY id DESC LIMIT 50)',
    board,
    board,
  )
}

// Simple in-memory rate limit.
const hits = new Map()
function limit(key, max, ms) {
  const recent = (hits.get(key) || []).filter((t) => t > Date.now() - ms)
  if (recent.length >= max) throw [429, 'Too many attempts, try again later']
  hits.set(key, [...recent, Date.now()])
}

// HTTP API under /api/. Errors are thrown as [status, message]
async function api(req) {
  let raw = ''
  for await (const chunk of req)
    if ((raw += chunk).length > 10_000) throw [413, 'Request too large']
  const body = JSON.parse(raw || '{}')
  const [, , action, board, sub] = req.url.split('?')[0].split('/')

  // Registration and login (no session needed)
  if (action === 'register' || action === 'login') {
    const name = String(body.name || '').toLowerCase(),
      password = String(body.password || '')
    if (!/^[a-z0-9_]{3,20}$/.test(name) || password.length < 8)
      throw [400, 'Name: 3-20 letters/digits. Password: 8+ characters.']
    if (action === 'login') limit(`login:${name}`, 10, 15 * 60_000)
    else limit(`register:${req.socket.remoteAddress}`, 20, 3_600_000)
    let user = get('SELECT * FROM users WHERE name=?', name)
    if (action === 'register') {
      if (user) throw [409, 'Name already taken']
      const salt = randomBytes(16)
      user = { salt, hash: scryptSync(password, salt, 64) }
      run('INSERT INTO users VALUES(?,?,?)', name, salt, user.hash)
    } else if (!user || !timingSafeEqual(scryptSync(password, user.salt, 64), user.hash))
      throw [401, 'Wrong name or password']
    const token = randomBytes(32).toString('hex')
    run('INSERT INTO sessions VALUES(?,?,?)', sha(token), name, Date.now() + 30 * 864e5)
    return { token, name }
  }

  // Everything below requires a valid session
  const user = userFor(req.headers.authorization?.slice(7))
  if (!user) throw [401, 'Please log in']

  // Account actions
  if (action === 'logout') {
    run('DELETE FROM sessions WHERE token=?', sha(req.headers.authorization.slice(7)))
    return {}
  }
  if (action === 'password') {
    limit(`password:${user}`, 10, 15 * 60_000)
    const row = get('SELECT * FROM users WHERE name=?', user)
    if (!timingSafeEqual(scryptSync(String(body.old), row.salt, 64), row.hash))
      throw [400, 'Wrong current password']
    if (String(body.password).length < 8) throw [400, 'Password: 8+ characters']
    const salt = randomBytes(16)
    run(
      'UPDATE users SET salt=?, hash=? WHERE name=?',
      salt,
      scryptSync(String(body.password), salt, 64),
      user,
    )
    run(
      'DELETE FROM sessions WHERE user=? AND token!=?',
      user,
      sha(req.headers.authorization.slice(7)),
    )
    return {}
  }

  // Board list for the home page
  if (action === 'boards' && !board)
    return all(
      `
    SELECT b.id, b.title, m.user IS NOT NULL AND m.role = 'owner' AS mine
    FROM boards b LEFT JOIN members m ON m.board = b.id AND m.user = ?
    WHERE m.user IS NOT NULL
       OR (b.link != 'none' AND b.id IN (SELECT board FROM visits WHERE user = ?))
    ORDER BY b.rowid DESC`,
      user,
      user,
    )
  const role = action === 'boards' && board && roleFor(board, user)
  if (!role) throw [403, 'No access to this board']

  // Board management
  if (sub === 'delete' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can delete']
    run('INSERT INTO deleted VALUES(?)', board)
    run('DELETE FROM boards WHERE id=?', board)
    for (const table of ['members', 'versions', 'visits'])
      run(`DELETE FROM ${table} WHERE board=?`, board)
    reconnect(board)
    return {}
  }
  if (sub === 'leave' && req.method === 'POST') {
    if (role === 'owner') throw [400, 'Owners delete the board instead']
    run('DELETE FROM members WHERE board=? AND user=?', board, user)
    run('DELETE FROM visits WHERE board=? AND user=?', board, user)
    reconnect(board)
    return {}
  }
  if (sub === 'title' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can rename']
    run(
      'UPDATE boards SET title=? WHERE id=?',
      String(body.title).trim().slice(0, 60),
      board,
    )
    return {}
  }

  // Sharing: link access and individual invites
  if (sub === 'sharing') {
    if (role !== 'owner') throw [403, 'Only the owner can share']
    return {
      link: get('SELECT link FROM boards WHERE id=?', board).link,
      members: all(
        "SELECT user AS name, role FROM members WHERE board=? AND role!='owner'",
        board,
      ),
    }
  }
  if (sub === 'access' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can share']
    if (!['none', 'viewer', 'editor'].includes(body.link)) throw [400, 'Invalid access']
    run('UPDATE boards SET link=? WHERE id=?', body.link, board)
    reconnect(board)
    return {}
  }
  if (sub === 'members' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can share']
    const name = String(body.name || '').toLowerCase()
    if (name === user || !get('SELECT 1 FROM users WHERE name=?', name))
      throw [400, 'No such user']
    if (['editor', 'viewer'].includes(body.role))
      run('INSERT OR REPLACE INTO members VALUES(?,?,?)', board, name, body.role)
    else run('DELETE FROM members WHERE board=? AND user=?', board, name)
    reconnect(board)
    return {}
  }

  // Version history
  if (sub === 'versions') {
    if (req.method === 'POST') {
      if (role === 'viewer') throw [403, 'View only']
      const doc = server.documents.get(board)
      if (doc) addVersion(board, Y.encodeStateAsUpdate(doc))
      return {}
    }
    return all(
      'SELECT created, state FROM versions WHERE board=? ORDER BY id DESC',
      board,
    ).map((v) => ({ created: v.created, state: Buffer.from(v.state).toString('base64') }))
  }
  return { role }
}

// One server handles both HTTP requests and WebSocket sync
const server = Server.configure({
  port: Number(process.env.PORT) || 1234,
  async onRequest({ request, response }) {
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    let status = 200,
      result = {}
    if (request.method !== 'OPTIONS' && request.url.startsWith('/api/')) {
      try {
        result = await api(request)
      } catch (e) {
        if (!Array.isArray(e)) console.error(e)
        status = e[0] || 500
        result = { error: e[1] || 'Server error' }
      }
    }
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(result))
    throw null // stops Hocuspocus from sending its default response
  },

  // Reject oversized updates
  async beforeHandleMessage({ update }) {
    if (update.length > 500_000) throw new Error('Update too large')
  },

  // Runs for every WebSocket connection
  async onAuthenticate({ token, documentName, connection }) {
    const user = userFor(token)
    const role = user && roleFor(documentName, user)
    if (!role) throw new Error('No access')
    if (role === 'viewer') connection.readOnly = true // enforced by the server
  },

  // Load and save the board document
  async onLoadDocument({ documentName, document }) {
    const row = get('SELECT state FROM boards WHERE id=?', documentName)
    if (row?.state) Y.applyUpdate(document, row.state)
  },
  async onStoreDocument({ documentName, document }) {
    const state = Y.encodeStateAsUpdate(document)
    run('UPDATE boards SET state=? WHERE id=?', state, documentName)
    const last = get(
      'SELECT MAX(created) AS t FROM versions WHERE board=?',
      documentName,
    ).t
    if (!last || Date.now() - last > 5 * 60_000) addVersion(documentName, state)
  },
})
server.listen()
