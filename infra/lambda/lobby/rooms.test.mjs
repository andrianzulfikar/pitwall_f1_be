import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// AWS SDK hanya ada di runtime Lambda: diganti tabel di memori yang mengevaluasi ConditionExpression handler
const STUB = `
export class DynamoDBClient {}
class Cmd { constructor(input) { this.input = input; } }
export class PutCommand extends Cmd {}
export class QueryCommand extends Cmd {}
export class DeleteCommand extends Cmd {}
export class UpdateCommand extends Cmd {}
export const DynamoDBDocumentClient = { from: () => ({ send: (c) => globalThis.fakeDdb(c.constructor.name, c.input) }) };
`;
registerHooks({
  resolve: (spec, ctx, next) =>
    spec.startsWith('@aws-sdk/')
      ? { url: 'data:text/javascript,' + encodeURIComponent(STUB), shortCircuit: true }
      : next(spec, ctx),
});

const table = new Map();
const keyOf = (o) => `${o.PK}|${o.SK}`;

function conditionHolds(input, item) {
  if (!input.ConditionExpression) return true;
  const val = input.ExpressionAttributeValues ?? {};
  return input.ConditionExpression.split(' OR ').some((c) => {
    if (c === 'attribute_not_exists(PK)') return !item;
    const [name, op, ref] = c.split(' ');
    const left = item?.[input.ExpressionAttributeNames?.[name] ?? name];
    if (op === '=') return left === val[ref];
    if (op === '<=') return left <= val[ref];
    throw new Error(`Kondisi tidak dikenal: ${c}`);
  });
}

globalThis.fakeDdb = async (name, input) => {
  if (name === 'QueryCommand') {
    return { Items: [...table.values()].filter((i) => i.PK === input.ExpressionAttributeValues[':pk']) };
  }
  if (name === 'UpdateCommand') return {};
  const key = keyOf(input.Item ?? input.Key);
  if (!conditionHolds(input, table.get(key))) {
    throw Object.assign(new Error('conditional'), { name: 'ConditionalCheckFailedException' });
  }
  if (name === 'PutCommand') table.set(key, input.Item);
  else table.delete(key);
  return {};
};

const { handler } = await import('./index.mjs');
const post = async (path, body) => {
  const res = await handler({ requestContext: { http: { method: 'POST' } }, rawPath: path, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};
const room = () => table.get('LOBBY_ROOM|ABC');
const hostRoom = { sessionId: 'host', hostName: 'Host', roomCode: 'ABC', circuitId: 'spa', totalLaps: 10 };

beforeEach(async () => {
  table.clear();
  await post('/lobby/room', hostRoom);
});

test('Tamu keluar: room host tetap ada', async () => {
  assert.equal((await post('/lobby/leave', { sessionId: 'tamu', roomCode: 'ABC' })).status, 200);
  assert.equal((await post('/lobby/leave', { roomCode: 'ABC' })).status, 200);
  assert.equal(room()?.hostSessionId, 'host');
});

test('Host keluar: room dihapus', async () => {
  await post('/lobby/leave', { sessionId: 'host', roomCode: 'ABC' });
  assert.equal(room(), undefined);
});

test('Tamu tidak bisa menimpa room host', async () => {
  const res = await post('/lobby/room', { ...hostRoom, sessionId: 'tamu', hostName: 'Tamu', circuitId: 'monza', totalLaps: 1, started: true });
  assert.equal(res.status, 200);
  assert.equal(res.body.isHost, false);
  assert.deepEqual([room().hostName, room().circuitId, room().totalLaps, room().started], ['Host', 'spa', 10, false]);
});

test('Host bisa memulai balapan, dan room kedaluwarsa bisa dipakai ulang', async () => {
  assert.equal((await post('/lobby/room', { ...hostRoom, started: true })).body.isHost, true);
  assert.equal(room().started, true);
  room().ttl = 1;
  assert.equal((await post('/lobby/room', { ...hostRoom, sessionId: 'baru', hostName: 'Baru' })).body.isHost, true);
  assert.equal(room().hostSessionId, 'baru');
});

test('Sirkuit room: Red Bull Ring diterima, id tak dikenal jatuh ke Monza', async () => {
  await post('/lobby/room', { ...hostRoom, circuitId: 'redbullring' });
  assert.equal(room().circuitId, 'redbullring');
  await post('/lobby/room', { ...hostRoom, circuitId: 'x<script>' });
  assert.equal(room().circuitId, 'monza');
});

const state = async () => JSON.parse((await handler({ requestContext: { http: { method: 'GET' } }, rawPath: '/lobby/state' })).body);

test('Garasi: pembalap, siap, cuaca & waktu diteruskan; nilai rusak jadi default', async () => {
  await post('/lobby/room', { ...hostRoom, circuitId: 'interlagos', weather: 'heavy', timeOfDay: 'night', driverId: 3, ready: true });
  await post('/lobby/heartbeat', { sessionId: 'tamu', name: 'Tamu', status: 'in_room', roomCode: 'ABC', driverId: 99, ready: 'ya' });
  let s = await state();
  assert.deepEqual([s.rooms[0].circuitId, s.rooms[0].weather, s.rooms[0].timeOfDay], ['interlagos', 'heavy', 'night']);
  const user = (id) => s.users.find((u) => u.sessionId === id);
  assert.deepEqual([user('host').driverId, user('host').ready, user('tamu').driverId, user('tamu').ready], [3, true, 0, false]);

  await post('/lobby/room', { ...hostRoom, circuitId: '<b>', weather: 'salju', timeOfDay: 7 });
  s = await state();
  assert.deepEqual([s.rooms[0].circuitId, s.rooms[0].weather, s.rooms[0].timeOfDay], ['monza', 'dry', 'day']);

  const { body } = await post('/lobby/sync', { roomCode: 'ABC', sessionId: 'tamu', driverId: 20 });
  assert.equal(body.peers[0].driverId, 20);
});

test('Sync: grid & waktu lap formasi diteruskan; grid rusak atau klien lama tidak menyimpan field', async () => {
  const { sanitizeGrid } = await import('./sanitize.mjs');
  const grid = Array.from({ length: 20 }, (_, i) => 20 - i);
  assert.deepEqual(sanitizeGrid(grid), grid);
  for (const bad of [undefined, 'x', grid.slice(1), [...grid.slice(1), 2], [...grid.slice(1), 21], grid.map(String)]) {
    assert.equal(sanitizeGrid(bad), undefined);
  }

  const at = Date.now() - 300_000;
  const res = await post('/lobby/sync', { roomCode: 'ABC', sessionId: 'host', formationAt: at, grid, gridAt: at + 1000 });
  const [me] = res.body.peers;
  assert.deepEqual([me.formationAt, me.gridAt, me.grid], [at, at + 1000, grid]);

  await post('/lobby/sync', { roomCode: 'ABC', sessionId: 'lama' });
  await post('/lobby/sync', { roomCode: 'ABC', sessionId: 'rusak', grid: [1, 2], gridAt: at });
  for (const sid of ['lama', 'rusak']) {
    const item = table.get(`RACE#ABC|${sid}`);
    assert.ok(!('grid' in item) && !('gridAt' in item), sid);
    assert.ok(Object.values(item).every((v) => v !== undefined), sid);
  }
});

test('Kualifikasi: jumlah lap host dan hasilnya diteruskan; nilai rusak atau klien lama aman', async () => {
  const laps = async (qualiLaps) => {
    await post('/lobby/room', { ...hostRoom, qualiLaps });
    return (await state()).rooms[0].qualiLaps;
  };
  assert.deepEqual([await laps(3), await laps(99), await laps('x'), await laps(undefined)], [3, 5, 1, 1]);

  const at = Date.now() - 60_000;
  const quali = Array.from({ length: 20 }, (_, i) => (i === 4 ? 0 : 80_000 + i));
  const { body } = await post('/lobby/sync', { roomCode: 'QUA', sessionId: 'host', qualiMs: 80_000, quali, qualiAt: at });
  assert.deepEqual([body.peers[0].qualiMs, body.peers[0].quali, body.peers[0].qualiAt], [80_000, quali, at]);

  await post('/lobby/sync', { roomCode: 'QUA', sessionId: 'rusak', qualiMs: -4, quali: [1], qualiAt: at });
  const item = table.get('RACE#QUA|rusak');
  assert.ok(!('quali' in item) && !('qualiAt' in item) && item.qualiMs === 0);
});
