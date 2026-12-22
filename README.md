# Loadboard

Design system architecture on a shared board (React, React Flow, Yjs, Hocuspocus).

## Running locally
Requires Node.js 20 or newer.

    npm install
    npm run server   # terminal 1: sync server on port 1234
    npm run dev      # terminal 2: the app

Open the app, click "Copy invite link" and paste it into a second window.

## Deployment
GitHub Pages hosts only the frontend. Host `server/` elsewhere and set the
`WS_URL` repository variable (wss://...) to its address.

There is no authentication yet: anyone with a room link can edit it.

## Roadmap
- [x] Single-user board
- [x] Live collaboration
- [ ] Accounts and version history
- [ ] Traffic simulation
