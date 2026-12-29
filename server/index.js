import { Server, LobbyRoom } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import compression from 'compression';
import fs from 'node:fs'; import http from 'node:http'; import https from 'node:https'; import os from 'node:os'; import path from 'node:path';
import { initPhysics } from '../shared/physics.js';
import { PigeonRoom } from './room.js';

const port = +(process.env.PORT || 3000), { CERT, KEY } = process.env, dist = path.resolve(import.meta.dirname, process.env.DIST || '../dist');
await initPhysics();
const http1 = CERT && KEY ? https.createServer({ cert: fs.readFileSync(CERT), key: fs.readFileSync(KEY) }) : http.createServer();
const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ server: http1, pingInterval: 4000, maxPayload: 8192 }),
  express: (app) => { app.use(compression()); app.use(express.static(dist, { maxAge: '1h', setHeaders: (r, f) => f.endsWith('.html') && r.setHeader('Cache-Control', 'no-cache') })); },
});
server.define('lobby', LobbyRoom);
server.define('pigeons', PigeonRoom).enableRealtimeListing();
await server.listen(port);
const proto = CERT && KEY ? 'https' : 'http';
console.log(`\n  Голуб-шпигун запущено\n  На цьому ПК:   ${proto}://localhost:${port}`);
for (const l of Object.values(os.networkInterfaces()).flat()) if (l.family === 'IPv4' && !l.internal) console.log(`  У мережі:      ${proto}://${l.address}:${port}`);
