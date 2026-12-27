// Netjam server: accounts, permissions, board storage and real-time sync.

import { Server } from '@hocuspocus/server'
import pg from 'pg'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import * as Y from 'yjs'

// Database: PostgreSQL, the address comes from the DATABASE_URL variable
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
pg.types.setTypeParser(20, Number) // return BIGINT and COUNT(*) as numbers
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
// Hosted databases drop idle connections; that must not crash the server
pool.on('error', (error) => console.error(error.message))

await pool.query(`
  CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, salt BYTEA, hash BYTEA);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, username TEXT, expires BIGINT);
  CREATE TABLE IF NOT EXISTS boards(
    id TEXT PRIMARY KEY, state BYTEA, link TEXT DEFAULT 'none', title TEXT, seq BIGSERIAL);
  CREATE TABLE IF NOT EXISTS members(
    board TEXT, username TEXT, role TEXT, PRIMARY KEY(board, username));
  CREATE TABLE IF NOT EXISTS versions(
    id BIGSERIAL PRIMARY KEY, board TEXT, state BYTEA, created BIGINT);
  -- boards opened through a link, so they show up on the home page
  CREATE TABLE IF NOT EXISTS visits(
    board TEXT, username TEXT, PRIMARY KEY(board, username));
  -- ids of deleted boards, so an old link can't recreate them
  CREATE TABLE IF NOT EXISTS deleted(id TEXT PRIMARY KEY);
`)

// Small query helpers. "?" placeholders become $1, $2, ...
const all = async (sql, ...values) => {
  let i = 0
  return (
    await pool.query(
      sql.replace(/\?/g, () => `$${++i}`),
      values,
    )
  ).rows
}
const get = async (sql, ...values) => (await all(sql, ...values))[0]
const run = all
const sha = (t) => createHash('sha256').update(t).digest('hex')
const userFor = async (token) =>
  (
    await get(
      'SELECT username AS "user" FROM sessions WHERE token=? AND expires>?',
      sha(token || ''),
      Date.now(),
    )
  )?.user

// The first person to open a new room becomes its owner.
// Returns the role of a user on a board, or undefined if there is no access
async function roleFor(board, user) {
  if (await get('SELECT 1 FROM deleted WHERE id=?', board)) return
  if (!(await get('SELECT 1 FROM boards WHERE id=?', board))) {
    if (
      (
        await get(
          "SELECT COUNT(*) AS n FROM members WHERE username=? AND role='owner'",
          user,
        )
      ).n >= 50
    )
      return
    await await run(
      `WITH created AS (INSERT INTO boards(id) VALUES(?) ON CONFLICT DO NOTHING RETURNING id)
       INSERT INTO members SELECT id, ?, 'owner' FROM created`,
      board,
      user,
    )
  }
  const member = await get(
    'SELECT role FROM members WHERE board=? AND username=?',
    board,
    user,
  )
  const { link } = await get('SELECT link FROM boards WHERE id=?', board)
  if (member?.role === 'owner' || link === 'none') return member?.role
  await run('INSERT INTO visits VALUES(?,?) ON CONFLICT DO NOTHING', board, user)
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
async function addVersion(board, state) {
  if (!(await get('SELECT 1 FROM boards WHERE id=?', board))) return
  await run(
    'INSERT INTO versions(board,state,created) VALUES(?,?,?)',
    board,
    state,
    Date.now(),
  )
  await run(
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
    let user = await get('SELECT * FROM users WHERE name=?', name)
    if (action === 'register') {
      if (user) throw [409, 'Name already taken']
      const salt = randomBytes(16)
      user = { salt, hash: scryptSync(password, salt, 64) }
      await run('INSERT INTO users VALUES(?,?,?)', name, salt, user.hash)
    } else if (!user || !timingSafeEqual(scryptSync(password, user.salt, 64), user.hash))
      throw [401, 'Wrong name or password']
    const token = randomBytes(32).toString('hex')
    await run(
      'INSERT INTO sessions VALUES(?,?,?)',
      sha(token),
      name,
      Date.now() + 30 * 864e5,
    )
    return { token, name }
  }

  // Everything below requires a valid session
  const user = await userFor(req.headers.authorization?.slice(7))
  if (!user) throw [401, 'Please log in']

  // Account actions
  if (action === 'logout') {
    await run(
      'DELETE FROM sessions WHERE token=?',
      sha(req.headers.authorization.slice(7)),
    )
    return {}
  }
  if (action === 'password') {
    limit(`password:${user}`, 10, 15 * 60_000)
    const row = await get('SELECT * FROM users WHERE name=?', user)
    if (!timingSafeEqual(scryptSync(String(body.old), row.salt, 64), row.hash))
      throw [400, 'Wrong current password']
    if (String(body.password).length < 8) throw [400, 'Password: 8+ characters']
    const salt = randomBytes(16)
    await run(
      'UPDATE users SET salt=?, hash=? WHERE name=?',
      salt,
      scryptSync(String(body.password), salt, 64),
      user,
    )
    await run(
      'DELETE FROM sessions WHERE username=? AND token!=?',
      user,
      sha(req.headers.authorization.slice(7)),
    )
    return {}
  }

  // Board list for the home page
  if (action === 'boards' && !board)
    return await all(
      `
    SELECT b.id, b.title, m.username IS NOT NULL AND m.role = 'owner' AS mine
    FROM boards b LEFT JOIN members m ON m.board = b.id AND m.username = ?
    WHERE m.username IS NOT NULL
       OR (b.link != 'none' AND b.id IN (SELECT board FROM visits WHERE username = ?))
    ORDER BY b.seq DESC`,
      user,
      user,
    )
  const role = action === 'boards' && board && (await roleFor(board, user))
  if (!role) throw [403, 'No access to this board']

  // Board management
  if (sub === 'delete' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can delete']
    await run('INSERT INTO deleted VALUES(?)', board)
    await run('DELETE FROM boards WHERE id=?', board)
    for (const table of ['members', 'versions', 'visits'])
      await run(`DELETE FROM ${table} WHERE board=?`, board)
    reconnect(board)
    return {}
  }
  if (sub === 'leave' && req.method === 'POST') {
    if (role === 'owner') throw [400, 'Owners delete the board instead']
    await run('DELETE FROM members WHERE board=? AND username=?', board, user)
    await run('DELETE FROM visits WHERE board=? AND username=?', board, user)
    reconnect(board)
    return {}
  }
  if (sub === 'title' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can rename']
    await run(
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
      link: (await get('SELECT link FROM boards WHERE id=?', board)).link,
      members: await all(
        "SELECT username AS name, role FROM members WHERE board=? AND role!='owner'",
        board,
      ),
    }
  }
  if (sub === 'access' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can share']
    if (!['none', 'viewer', 'editor'].includes(body.link)) throw [400, 'Invalid access']
    await run('UPDATE boards SET link=? WHERE id=?', body.link, board)
    reconnect(board)
    return {}
  }
  if (sub === 'members' && req.method === 'POST') {
    if (role !== 'owner') throw [403, 'Only the owner can share']
    const name = String(body.name || '').toLowerCase()
    if (name === user || !(await get('SELECT 1 FROM users WHERE name=?', name)))
      throw [400, 'No such user']
    if (['editor', 'viewer'].includes(body.role))
      await run(
        'INSERT INTO members VALUES(?,?,?) ON CONFLICT (board, username) DO UPDATE SET role = EXCLUDED.role',
        board,
        name,
        body.role,
      )
    else await run('DELETE FROM members WHERE board=? AND username=?', board, name)
    reconnect(board)
    return {}
  }

  // Version history
  if (sub === 'versions') {
    if (req.method === 'POST') {
      if (role === 'viewer') throw [403, 'View only']
      const doc = server.documents.get(board)
      if (doc) await addVersion(board, Y.encodeStateAsUpdate(doc))
      return {}
    }
    return (
      await all(
        'SELECT created, state FROM versions WHERE board=? ORDER BY id DESC',
        board,
      )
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
    const user = await userFor(token)
    const role = user && (await roleFor(documentName, user))
    if (!role) throw new Error('No access')
    if (role === 'viewer') connection.readOnly = true // enforced by the server
  },

  // Load and save the board document
  async onLoadDocument({ documentName, document }) {
    const row = await get('SELECT state FROM boards WHERE id=?', documentName)
    if (row?.state) Y.applyUpdate(document, row.state)
  },
  async onStoreDocument({ documentName, document }) {
    const state = Y.encodeStateAsUpdate(document)
    await run('UPDATE boards SET state=? WHERE id=?', state, documentName)
    const { t: last } = await get(
      'SELECT MAX(created) AS t FROM versions WHERE board=?',
      documentName,
    )
    if (!last || Date.now() - last > 5 * 60_000) await addVersion(documentName, state)
  },
})
server.listen()
