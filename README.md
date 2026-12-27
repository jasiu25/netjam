# Netjam

**Avoid network traffic jams.** Netjam is a collaborative board for designing system
architecture and checking where it gets clogged before you build it.

<<<<<<< HEAD
# THE APP IS COMPLETELY VIBECODED

## Running locally
Requires Node.js 22.13 or newer.
=======
## Features
- Drag and drop blocks: Client, Server, Database, Cache, Queue
- Traffic simulation with latency, overload and dropped requests
- Live collaboration with cursors
- Accounts, per-board roles (owner, editor, viewer) and link sharing
- Autosave and version history
>>>>>>> 5377f12 (Format code, add comments and README)

## Tech stack
React, TypeScript, React Flow, Yjs, Hocuspocus, SQLite, Vite.

## Getting started
You need Node.js 22.13 or newer.

```bash
npm install
npm run server   # terminal 1: API and sync server, port 1234
npm run dev      # terminal 2: web app, http://localhost:5173
```

## Using the board
| Action | How |
| --- | --- |
| Add a block | Drag it from the left panel, or click it |
| Connect blocks | Drag from a bottom dot to a top dot |
| Rename a block | Double-click it |
| Remove a connection | Double-click it |
| Select several | Shift + drag, or Ctrl/Cmd + click |
| Select all | Ctrl/Cmd + A |
| Delete selection | Delete or Backspace |

Click a block to edit its settings, then press **Run simulation**.

## How the simulation works
- Each Client sends its own traffic (requests per second).
- Traffic splits evenly between outgoing connections.
- With a Cache next to other targets, those targets receive only cache misses.
- Latency rises as a block approaches its capacity.
- Queues collect the requests they cannot handle yet.

It is a simplified model for comparing designs, not a load test.

## Project structure
```
server/index.js   API, permissions, storage, sync
src/App.tsx       board editor
src/store.ts      shared state and API helper
src/sim.ts        simulation logic
src/*.tsx         screens and dialogs
src/style.css     styles
```

## Configuration
| Variable | Used by | Purpose |
| --- | --- | --- |
| `PORT` | server | Port (default 1234) |
| `DB_PATH` | server | Database file (default `loadboard.db`) |
| `VITE_WS_URL` | web app | Server address, e.g. `wss://example.com` |

## Deployment
The included workflow publishes the web app to GitHub Pages (Settings → Pages →
Source: GitHub Actions). Pages cannot run the server, so host it separately on a
machine with a persistent disk and HTTPS, then set the `WS_URL` repository variable.

## Known limitations
- No password reset.
- No limit on the total size of a board.
- Loops are blocked when connecting, and are not simulated if they appear anyway.
