import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  DeleteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { sanitizeCircuit, sanitizeDriverId, sanitizeFinishedAt, sanitizeGrid, sanitizeLapMs, sanitizeLaps, sanitizeQuali, sanitizeQualiLaps, sanitizeTimeOfDay, sanitizeWeather } from './sanitize.mjs';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE_NAME = process.env.TABLE_NAME || 'PitwallF1-stg';

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type',
    },
    body: JSON.stringify(body),
  };
}

function sanitizeName(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = s.replace(/[^\w\s-]/g, '').slice(0, 24).trim();
  return cleaned || 'Driver';
}

function sanitizeCode(raw) {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return s.replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function sanitizeId(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return s.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

/** true = tulis berhasil, false = room milik host lain. Error lain tetap dilempar. */
async function sendIfHost(command) {
  try {
    await ddb.send(command);
    return true;
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') return false;
    throw err;
  }
}

function parseBody(event) {
  if (!event.body) return {};
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
  } catch {
    return {};
  }
}

export async function handler(event) {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
  const path = event.rawPath || event.requestContext?.http?.path || '/';
  if (method === 'OPTIONS') return json(204, {});

  const nowSec = Math.floor(Date.now() / 1000);

  try {
    if (method === 'POST' && path.endsWith('/lobby/heartbeat')) {
      const body = parseBody(event);
      const sessionId = sanitizeId(body.sessionId);
      if (!sessionId) return json(400, { error: 'sessionId required' });

      const name = sanitizeName(body.name);
      const status = body.status === 'in_room' ? 'in_room' : 'idle';
      const roomCode = status === 'in_room' ? sanitizeCode(body.roomCode) : '';
      const roomId = status === 'in_room' ? sanitizeId(body.roomId) : '';
      const circuitId = sanitizeCircuit(body.circuitId);

      await ddb.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: {
            PK: 'LOBBY_USER',
            SK: sessionId,
            sessionId,
            name,
            status,
            roomCode,
            roomId,
            circuitId,
            driverId: sanitizeDriverId(body.driverId),
            ready: body.ready === true,
            ttl: nowSec + 45,
          },
        })
      );
      return json(200, { ok: true, sessionId, ttl: nowSec + 45 });
    }

    if (method === 'GET' && path.endsWith('/lobby/state')) {
      const sessionId = sanitizeId(event.queryStringParameters?.sessionId);
      const [usersRes, roomsRes, invitesRes] = await Promise.all([
        ddb.send(
          new QueryCommand({
            TableName: TABLE_NAME,
            KeyConditionExpression: 'PK = :pk',
            ExpressionAttributeValues: { ':pk': 'LOBBY_USER' },
            Limit: 100,
          })
        ),
        ddb.send(
          new QueryCommand({
            TableName: TABLE_NAME,
            KeyConditionExpression: 'PK = :pk',
            ExpressionAttributeValues: { ':pk': 'LOBBY_ROOM' },
            Limit: 50,
          })
        ),
        sessionId
          ? ddb.send(
              new QueryCommand({
                TableName: TABLE_NAME,
                KeyConditionExpression: 'PK = :pk',
                ExpressionAttributeValues: { ':pk': `INVITE#${sessionId}` },
                Limit: 20,
              })
            )
          : Promise.resolve({ Items: [] }),
      ]);

      const users = (usersRes.Items || [])
        .filter((u) => (u.ttl || 0) > nowSec)
        .map((u) => ({
          sessionId: u.sessionId,
          name: u.name,
          status: u.status,
          roomCode: u.roomCode || '',
          roomId: u.roomId || '',
          circuitId: u.circuitId || 'monza',
          driverId: sanitizeDriverId(u.driverId),
          ready: u.ready === true,
        }));

      const rooms = (roomsRes.Items || [])
        .filter((r) => (r.ttl || 0) > nowSec)
        .map((r) => ({
          roomCode: r.roomCode,
          roomId: r.roomId,
          hostSessionId: r.hostSessionId,
          hostName: r.hostName,
          circuitId: r.circuitId,
          players: r.players || 1,
          maxPlayers: r.maxPlayers || 10,
          started: Boolean(r.started),
          startedAt: Number(r.startedAt) || 0,
          totalLaps: sanitizeLaps(r.totalLaps),
          qualiLaps: sanitizeQualiLaps(r.qualiLaps),
          weather: sanitizeWeather(r.weather),
          timeOfDay: sanitizeTimeOfDay(r.timeOfDay),
        }));

      const invites = (invitesRes.Items || [])
        .filter((inv) => (inv.ttl || 0) > nowSec)
        .map((inv) => ({
          id: inv.SK,
          fromSessionId: inv.fromSessionId,
          fromName: inv.fromName,
          roomCode: inv.roomCode,
          roomId: inv.roomId,
          circuitId: inv.circuitId,
        }));

      return json(200, { users, rooms, invites, serverNow: Date.now() });
    }

    if (method === 'POST' && path.endsWith('/lobby/room')) {
      const body = parseBody(event);
      const sessionId = sanitizeId(body.sessionId);
      const roomCode = sanitizeCode(body.roomCode);
      const roomId = sanitizeId(body.roomId || roomCode);
      if (!sessionId || !roomCode || !roomId) {
        return json(400, { error: 'sessionId, roomCode, roomId required' });
      }
      const hostName = sanitizeName(body.hostName);
      const circuitId = sanitizeCircuit(body.circuitId);
      const players = Math.max(1, Math.min(10, Number(body.players || 1) || 1));
      const started = Boolean(body.started);
      const totalLaps = sanitizeLaps(body.totalLaps);
      const qualiLaps = sanitizeQualiLaps(body.qualiLaps);
      const weather = sanitizeWeather(body.weather);
      const timeOfDay = sanitizeTimeOfDay(body.timeOfDay);
      // Waktu server saat host menekan Mulai Balapan: semua klien menyamakan hitung mundur ke sini
      const startedAt = started ? Date.now() : 0;

      const [isHost] = await Promise.all([
        // Hanya host yang boleh menimpa room-nya; room kedaluwarsa boleh dipakai ulang
        sendIfHost(
          new PutCommand({
            TableName: TABLE_NAME,
            ConditionExpression: 'attribute_not_exists(PK) OR hostSessionId = :sid OR #ttl <= :now',
            ExpressionAttributeNames: { '#ttl': 'ttl' },
            ExpressionAttributeValues: { ':sid': sessionId, ':now': nowSec },
            Item: {
              PK: 'LOBBY_ROOM',
              SK: roomCode,
              roomCode,
              roomId,
              hostSessionId: sessionId,
              hostName,
              circuitId,
              players,
              maxPlayers: 10,
              started,
              startedAt,
              totalLaps,
              qualiLaps,
              weather,
              timeOfDay,
              ttl: nowSec + 1800,
            },
          })
        ),
        ddb.send(
          new PutCommand({
            TableName: TABLE_NAME,
            Item: {
              PK: 'LOBBY_USER',
              SK: sessionId,
              sessionId,
              name: hostName,
              status: 'in_room',
              roomCode,
              roomId,
              circuitId,
              driverId: sanitizeDriverId(body.driverId),
              ready: body.ready === true,
              ttl: nowSec + 45,
            },
          })
        ),
      ]);

      return json(200, { ok: true, isHost, roomCode, roomId, circuitId, totalLaps });
    }

    if (method === 'POST' && path.endsWith('/lobby/leave')) {
      const body = parseBody(event);
      const sessionId = sanitizeId(body.sessionId);
      const roomCode = sanitizeCode(body.roomCode);
      if (sessionId) {
        await ddb.send(
          new UpdateCommand({
            TableName: TABLE_NAME,
            Key: { PK: 'LOBBY_USER', SK: sessionId },
            UpdateExpression: 'SET #st = :idle, roomCode = :empty, roomId = :empty, #ttl = :ttl',
            ExpressionAttributeNames: { '#st': 'status', '#ttl': 'ttl' },
            ExpressionAttributeValues: { ':idle': 'idle', ':empty': '', ':ttl': nowSec + 45 },
          })
        ).catch(() => {});
      }
      if (roomCode && sessionId) {
        // Tamu yang keluar tidak boleh menghapus room milik host
        await sendIfHost(
          new DeleteCommand({
            TableName: TABLE_NAME,
            Key: { PK: 'LOBBY_ROOM', SK: roomCode },
            ConditionExpression: 'hostSessionId = :sid',
            ExpressionAttributeValues: { ':sid': sessionId },
          })
        );
      }
      return json(200, { ok: true });
    }

    if (method === 'POST' && path.endsWith('/lobby/invite')) {
      const body = parseBody(event);
      const targetSessionId = sanitizeId(body.targetSessionId);
      const fromSessionId = sanitizeId(body.fromSessionId);
      const roomCode = sanitizeCode(body.roomCode);
      const roomId = sanitizeId(body.roomId || roomCode);
      if (!targetSessionId || !fromSessionId || !roomCode) {
        return json(400, { error: 'targetSessionId, fromSessionId, roomCode required' });
      }
      const inviteId = String(Date.now());
      await ddb.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: {
            PK: `INVITE#${targetSessionId}`,
            SK: inviteId,
            fromSessionId,
            fromName: sanitizeName(body.fromName),
            roomCode,
            roomId,
            circuitId: sanitizeCircuit(body.circuitId),
            ttl: nowSec + 120,
          },
        })
      );
      return json(200, { ok: true, id: inviteId });
    }

    if (method === 'POST' && path.endsWith('/lobby/sync')) {
      const body = parseBody(event);
      const roomCode = sanitizeCode(body.roomCode);
      const sessionId = sanitizeId(body.sessionId);
      if (!roomCode || !sessionId) {
        return json(400, { error: 'roomCode and sessionId required' });
      }
      const name = sanitizeName(body.name);
      const trackT = Math.max(0, Math.min(1, Number(body.trackT) || 0));
      const laneOffset = Math.max(-20, Math.min(20, Number(body.laneOffset) || 0));
      const speedKmh = Math.max(0, Math.min(380, Number(body.speedKmh) || 0));
      const lap = Math.max(1, Math.min(200, Number(body.lap) || 1));
      const totalProgress = Number.isFinite(Number(body.totalProgress)) ? Number(body.totalProgress) : 0;
      const tyreCompound = ['S', 'M', 'H', 'I', 'W'].includes(body.tyreCompound) ? body.tyreCompound : 'M';
      const carColor = /^#[0-9a-fA-F]{6}$/.test(body.carColor || '') ? body.carColor : '#10b981';
      const pitState = ['track', 'pit_in', 'pit_box', 'pit_out'].includes(body.pitState) ? body.pitState : 'track';
      const pitT = Math.max(0, Math.min(1, Number(body.pitT) || 0));
      // Waktu server saat posisi diterima: klien memproyeksikan posisi ke depan sesuai umur data
      const updatedAt = Date.now();
      const finishedAt = sanitizeFinishedAt(body.finishedAt, updatedAt);
      // Lap formasi: waktu selesai tiap pemain, dan grid yang ditetapkan pemimpin room
      const formationAt = sanitizeFinishedAt(body.formationAt, updatedAt);
      const grid = sanitizeGrid(body.grid);
      const gridAt = sanitizeFinishedAt(body.gridAt, updatedAt);
      // Kualifikasi: waktu terbaik pemain ini, dan hasil lengkap dari pemimpin room
      const quali = sanitizeQuali(body.quali);
      const qualiAt = sanitizeFinishedAt(body.qualiAt, updatedAt);

      await ddb.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: {
            PK: `RACE#${roomCode}`,
            SK: sessionId,
            sessionId,
            name,
            trackT,
            laneOffset,
            speedKmh,
            lap,
            totalProgress,
            tyreCompound,
            carColor,
            pitState,
            pitT,
            updatedAt,
            finishedAt,
            formationAt,
            // DynamoDB menolak undefined, jadi tanpa grid field-nya tidak ada
            ...(grid && gridAt && { grid, gridAt }),
            ...(quali && qualiAt && { quali, qualiAt }),
            qualiMs: sanitizeLapMs(body.qualiMs),
            driverId: sanitizeDriverId(body.driverId),
            ttl: nowSec + 20,
          },
        })
      );

      const peersRes = await ddb.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          KeyConditionExpression: 'PK = :pk',
          ExpressionAttributeValues: { ':pk': `RACE#${roomCode}` },
          Limit: 20,
        })
      );

      const peers = (peersRes.Items || [])
        .filter((p) => (p.ttl || 0) > nowSec)
        .map((p) => ({
          sessionId: p.sessionId,
          name: p.name,
          trackT: p.trackT || 0,
          laneOffset: p.laneOffset || 0,
          speedKmh: p.speedKmh || 0,
          lap: p.lap || 1,
          totalProgress: p.totalProgress || 0,
          tyreCompound: p.tyreCompound || 'M',
          carColor: p.carColor || '#10b981',
          pitState: p.pitState || 'track',
          pitT: p.pitT || 0,
          updatedAt: Number(p.updatedAt) || 0,
          finishedAt: Number(p.finishedAt) || 0,
          formationAt: Number(p.formationAt) || 0,
          grid: sanitizeGrid(p.grid),
          gridAt: Number(p.gridAt) || 0,
          quali: sanitizeQuali(p.quali),
          qualiAt: Number(p.qualiAt) || 0,
          qualiMs: sanitizeLapMs(p.qualiMs),
          driverId: sanitizeDriverId(p.driverId),
        }));

      return json(200, { peers, serverNow: Date.now() });
    }

    return json(404, { error: 'Not found' });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', path, method, err: String(err) }));
    return json(500, { error: 'Internal server error' });
  }
}
