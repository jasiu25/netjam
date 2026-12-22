# Netjam

Avoid network traffic jams: design system architecture on a shared board (React, React Flow, Yjs, Hocuspocus).

# THE APP IS COMPLETELY VIBECODED

## Running locally
Requires Node.js 22.13 or newer.

    npm install
    npm run server   # terminal 1: sync server on port 1234
    npm run dev      # terminal 2: the app

Open the app, click "Share" to set access, copy the link and paste it into a second window.

## Deployment
GitHub Pages hosts only the frontend. Host `server/` elsewhere and set the
`WS_URL` repository variable (wss://...) to its address.


## Roadmap
- [x] Single-user board
- [x] Live collaboration
- [x] Accounts and version history
- [x] Traffic simulation (simplified model: even load balancing)

## Accounts
The first user to open a new board owns it. Sharing: invite users by name, or let anyone with the link view or edit (login required).
Data is stored in SQLite (`DB_PATH`), so the server needs a persistent disk.
