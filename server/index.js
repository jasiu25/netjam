import { Server } from '@hocuspocus/server'

// Relays changes between everyone in the same room.
// Rooms are kept in memory only; database persistence comes in stage 3.
Server.configure({ port: Number(process.env.PORT) || 1234 }).listen()
