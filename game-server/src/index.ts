import { createRequire } from 'node:module';
import http from 'http';
import express from 'express';
import cors from 'cors';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { RaceRoom } from './rooms/RaceRoom.js';
import { LobbyRoom } from './rooms/LobbyRoom.js';

const PORT = Number(process.env.PORT ?? 2567);
const BE_VERSION: string = createRequire(import.meta.url)('../package.json').version;

const app = express();
const allowedOrigin = process.env.ALLOWED_ORIGIN || '*';
app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: '16kb' }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'pitwall-f1-game-server',
    version: BE_VERSION,
    ts: new Date().toISOString(),
  });
});

const server = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({ server }),
});

gameServer.define('monza_race', RaceRoom);
gameServer.define('pitwall_lobby', LobbyRoom);

gameServer.listen(PORT).then(() => {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'info',
      service: 'pitwall-f1-game-server',
      version: BE_VERSION,
      message: `Colyseus listening on port ${PORT}`,
    })
  );
});
