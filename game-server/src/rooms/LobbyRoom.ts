import { Client, Room } from 'colyseus';

export interface LobbyUserEntry {
  sessionId: string;
  name: string;
  status: 'idle' | 'in_room';
  roomCode: string;
  roomId: string;
  circuitId: string;
}

export interface LobbyRoomEntry {
  roomCode: string;
  roomId: string;
  hostSessionId: string;
  hostName: string;
  circuitId: string;
  players: number;
  maxPlayers: number;
}

const INVITE_WINDOW_MS = 10_000;
const MAX_INVITES_PER_WINDOW = 5;

function sanitizeName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = s.replace(/[^\w\s-]/g, '').slice(0, 24).trim();
  return cleaned || 'Driver';
}

function sanitizeCode(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return s.replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function sanitizeCircuit(raw: unknown): string {
  const allowed = ['monza', 'monaco', 'silverstone', 'spa', 'suzuka', 'redbullring'];
  return typeof raw === 'string' && allowed.includes(raw) ? raw : 'monza';
}

/**
 * Ruang lobi global Pitwall F1 untuk menampilkan pemain yang sedang online,
 * daftar room balapan aktif, serta mengirim undangan langsung antar pemain.
 */
export class LobbyRoom extends Room {
  private users = new Map<string, LobbyUserEntry>();
  private rooms = new Map<string, LobbyRoomEntry>();
  private inviteTimestamps = new Map<string, number[]>();

  onCreate(): void {
    this.maxClients = 100;

    this.onMessage('set_profile', (client, payload: { name?: unknown }) => {
      const user = this.users.get(client.sessionId);
      if (!user) return;
      user.name = sanitizeName(payload?.name);
      for (const room of this.rooms.values()) {
        if (room.hostSessionId === client.sessionId) {
          room.hostName = user.name;
        }
      }
      this.broadcastState();
    });

    this.onMessage(
      'register_room',
      (client, payload: { roomCode?: unknown; roomId?: unknown; circuitId?: unknown; players?: unknown }) => {
        const user = this.users.get(client.sessionId);
        if (!user) return;
        const roomCode = sanitizeCode(payload?.roomCode);
        const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim().slice(0, 64) : '';
        if (!roomCode || !roomId) return;

        const circuitId = sanitizeCircuit(payload?.circuitId);
        const players = Math.max(1, Math.min(10, Number(payload?.players ?? 1) || 1));

        user.status = 'in_room';
        user.roomCode = roomCode;
        user.roomId = roomId;
        user.circuitId = circuitId;

        const existing = this.rooms.get(roomCode);
        if (existing) {
          existing.players = players;
          existing.circuitId = circuitId;
        } else {
          this.rooms.set(roomCode, {
            roomCode,
            roomId,
            hostSessionId: client.sessionId,
            hostName: user.name,
            circuitId,
            players,
            maxPlayers: 10,
          });
        }
        this.broadcastState();
      }
    );

    this.onMessage('leave_room', (client) => {
      this.removeUserFromRoom(client.sessionId);
      this.broadcastState();
    });

    this.onMessage(
      'send_invite',
      (client, payload: { targetSessionId?: unknown; roomCode?: unknown; roomId?: unknown; circuitId?: unknown }) => {
        const fromUser = this.users.get(client.sessionId);
        if (!fromUser) return;

        if (!this.checkInviteRateLimit(client.sessionId)) {
          client.send('lobby_error', { message: 'Terlalu banyak undangan. Tunggu beberapa detik.' });
          return;
        }

        const targetId = typeof payload?.targetSessionId === 'string' ? payload.targetSessionId : '';
        const targetClient = this.clients.find((c) => c.sessionId === targetId);
        if (!targetClient) {
          client.send('lobby_error', { message: 'Pemain sudah offline.' });
          return;
        }

        const roomCode = sanitizeCode(payload?.roomCode || fromUser.roomCode);
        const roomId = typeof payload?.roomId === 'string' && payload.roomId ? payload.roomId.slice(0, 64) : fromUser.roomId;
        const circuitId = sanitizeCircuit(payload?.circuitId || fromUser.circuitId);
        if (!roomCode || !roomId) return;

        targetClient.send('invite_received', {
          fromSessionId: client.sessionId,
          fromName: fromUser.name,
          roomCode,
          roomId,
          circuitId,
        });
      }
    );
  }

  onJoin(client: Client, options?: { name?: unknown }): void {
    this.users.set(client.sessionId, {
      sessionId: client.sessionId,
      name: sanitizeName(options?.name),
      status: 'idle',
      roomCode: '',
      roomId: '',
      circuitId: 'monza',
    });
    this.broadcastState();
  }

  onLeave(client: Client): void {
    this.removeUserFromRoom(client.sessionId);
    this.users.delete(client.sessionId);
    this.inviteTimestamps.delete(client.sessionId);
    this.broadcastState();
  }

  private removeUserFromRoom(sessionId: string): void {
    const user = this.users.get(sessionId);
    if (!user) return;
    const oldCode = user.roomCode;
    user.status = 'idle';
    user.roomCode = '';
    user.roomId = '';

    if (oldCode) {
      const stillInRoom = Array.from(this.users.values()).filter((u) => u.roomCode === oldCode);
      if (stillInRoom.length === 0) {
        this.rooms.delete(oldCode);
      } else {
        const room = this.rooms.get(oldCode);
        if (room) {
          room.players = stillInRoom.length;
          if (room.hostSessionId === sessionId) {
            room.hostSessionId = stillInRoom[0].sessionId;
            room.hostName = stillInRoom[0].name;
          }
        }
      }
    }
  }

  private checkInviteRateLimit(sessionId: string): boolean {
    const now = Date.now();
    const list = (this.inviteTimestamps.get(sessionId) ?? []).filter((t) => now - t < INVITE_WINDOW_MS);
    if (list.length >= MAX_INVITES_PER_WINDOW) {
      this.inviteTimestamps.set(sessionId, list);
      return false;
    }
    list.push(now);
    this.inviteTimestamps.set(sessionId, list);
    return true;
  }

  private broadcastState(): void {
    this.broadcast('lobby_state', {
      users: Array.from(this.users.values()),
      rooms: Array.from(this.rooms.values()),
    });
  }
}
