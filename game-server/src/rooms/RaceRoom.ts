import { Client, Room } from 'colyseus';
import { ArraySchema, MapSchema, Schema, type } from '@colyseus/schema';

export class CarSchema extends Schema {
  @type('number') id = 0;
  @type('number') teamIndex = 0;
  @type('string') code = '';
  @type('number') lap = 1;
  @type('number') trackT = 0;
  @type('number') totalProgress = 0;
  @type('number') speedKmh = 285;
  @type('string') tyreCompound = 'M';
  @type('number') tyreLife = 100;
  @type('number') tyreTemp = 84;
  @type('number') fuelKg = 50;
  @type('number') ersBattery = 82;
  @type('string') pace = 'balanced';
  @type('string') ersMode = 'auto';
  @type('string') pitState = 'track';
  @type('number') pitT = 0;
  @type('boolean') boxRequested = false;
  @type('string') nextTyre = 'H';
  @type('string') ownerSessionId = '';
}

// Sama dengan FE src/core/config.ts dan LobbyFn sanitize.mjs
const DEFAULT_TOTAL_LAPS = 5;
const MAX_TOTAL_LAPS = 30;

export class RaceState extends Schema {
  @type([CarSchema]) cars = new ArraySchema<CarSchema>();
  @type({ map: 'number' }) playerTeams = new MapSchema<number>();
  @type('number') totalLaps = DEFAULT_TOTAL_LAPS;
  @type('number') activePlayers = 0;
  @type('number') spectators = 0;
}

const TEAM_DRIVERS: Array<[string, string]> = [
  ['MAR', 'TAN'],
  ['HOL', 'WES'],
  ['KIN', 'KLE'],
  ['ROY', 'VEG'],
  ['MOR', 'FLO'],
  ['DUB', 'NOV'],
  ['ALI', 'COS'],
  ['BRA', 'PAR'],
  ['SIL', 'CRU'],
  ['DAS', 'BER'],
];

const PACE_SPEED: Record<string, number> = { save: 0.96, balanced: 1.0, push: 1.038 };
const PACE_WEAR: Record<string, number> = { save: 0.72, balanced: 1.0, push: 1.42 };
const TYRE_SPEED: Record<string, number> = { S: 1.035, M: 1.0, H: 0.975 };
const TYRE_WEAR: Record<string, number> = { S: 2.3, M: 1.45, H: 0.95 };

/**
 * Room balap otoritatif: maksimal 10 pemain aktif (1 tim = 2 mobil) + spectator.
 * Server menghitung posisi 20 mobil pada 10 Hz & memvalidasi kepemilikan mobil.
 */
export class RaceRoom extends Room<RaceState> {
  private readonly pitTimers = new Map<number, number>();
  private readonly cmdCounts = new Map<string, { count: number; resetAt: number }>();

  onCreate(options?: { totalLaps?: number }): void {
    this.setState(new RaceState());
    const laps = Math.round(Number(options?.totalLaps));
    if (Number.isFinite(laps) && laps >= 1) this.state.totalLaps = Math.min(MAX_TOTAL_LAPS, laps);
    this.maxClients = 110; // 10 pemain + hingga 100 spectator

    for (let i = 0; i < 20; i++) {
      const teamIdx = Math.floor(i / 2);
      const slot = i % 2;
      const car = new CarSchema();
      car.id = i + 1;
      car.teamIndex = teamIdx;
      car.code = TEAM_DRIVERS[teamIdx][slot];
      car.trackT = (0.985 - i * 0.011 + 1) % 1;
      car.totalProgress = car.trackT - 1;
      this.state.cars.push(car);
    }

    this.onMessage('command', (client, payload: { driverId?: number; action?: string; val?: string }) => {
      this.handleCommand(client, payload);
    });

    // Tick simulasi otoritatif 10 Hz (hemat CPU di EC2 t3.micro)
    this.setSimulationInterval((dtMs) => this.stepSimulation(dtMs / 1000), 100);
  }

  onJoin(client: Client, options: { mode?: string }): void {
    const wantSpectator = options?.mode === 'spectator';
    if (!wantSpectator) {
      const usedTeams = new Set(this.state.playerTeams.values());
      let freeTeam = -1;
      for (let t = 0; t < 10; t++) {
        if (!usedTeams.has(t)) {
          freeTeam = t;
          break;
        }
      }
      if (freeTeam !== -1) {
        this.state.playerTeams.set(client.sessionId, freeTeam);
        this.state.activePlayers = this.state.playerTeams.size;
        for (const car of this.state.cars) {
          if (car.teamIndex === freeTeam) car.ownerSessionId = client.sessionId;
        }
        client.send('assigned', { role: 'player', teamIndex: freeTeam });
        return;
      }
    }

    this.state.spectators++;
    client.send('assigned', { role: 'spectator', teamIndex: -1 });
  }

  onLeave(client: Client): void {
    this.cmdCounts.delete(client.sessionId);
    const teamIdx = this.state.playerTeams.get(client.sessionId);
    if (teamIdx !== undefined) {
      this.state.playerTeams.delete(client.sessionId);
      this.state.activePlayers = this.state.playerTeams.size;
      for (const car of this.state.cars) {
        if (car.teamIndex === teamIdx) car.ownerSessionId = '';
      }
    } else if (this.state.spectators > 0) {
      this.state.spectators--;
    }
  }

  private handleCommand(
    client: Client,
    payload: { driverId?: number; action?: string; val?: string }
  ): void {
    // Rate-limit F1: maksimal 10 command per detik per klien
    const now = Date.now();
    const entry = this.cmdCounts.get(client.sessionId);
    if (!entry || now > entry.resetAt) {
      this.cmdCounts.set(client.sessionId, { count: 1, resetAt: now + 1000 });
    } else {
      entry.count++;
      if (entry.count > 10) return;
    }

    const teamIdx = this.state.playerTeams.get(client.sessionId);
    if (teamIdx === undefined) return; // Spectator tidak boleh mengirim command

    const car = this.state.cars.find((c) => c.id === payload.driverId);
    if (!car || car.teamIndex !== teamIdx) return; // Anti-cheat: hanya kontrol mobil tim sendiri

    if (payload.action === 'pace' && payload.val && payload.val in PACE_SPEED) {
      car.pace = payload.val;
    } else if (payload.action === 'ers' && payload.val && ['harvest', 'auto', 'overtake'].includes(payload.val)) {
      car.ersMode = payload.val;
    } else if (payload.action === 'tyre' && payload.val && payload.val in TYRE_SPEED) {
      car.nextTyre = payload.val;
    } else if (payload.action === 'box' && car.pitState === 'track') {
      car.boxRequested = !car.boxRequested;
    }
  }

  private stepSimulation(dt: number): void {
    for (const car of this.state.cars) {
      if (car.lap > this.state.totalLaps) continue;

      if (!car.ownerSessionId && car.pitState === 'track' && !car.boxRequested && car.tyreLife < 26) {
        car.boxRequested = true;
        car.nextTyre = car.tyreCompound === 'S' ? 'M' : 'H';
      }

      if (car.pitState !== 'track') {
        this.stepPit(car, dt);
        continue;
      }

      const pSpeed = PACE_SPEED[car.pace] ?? 1.0;
      const tSpeed = TYRE_SPEED[car.tyreCompound] ?? 1.0;
      const wearPenalty = car.tyreLife < 20 ? 0.91 : 1.0 - (100 - car.tyreLife) * 0.0005;

      let ersBoost = 1.0;
      if (car.ersMode === 'overtake' && car.ersBattery > 5) {
        ersBoost = 1.035;
        car.ersBattery = Math.max(0, car.ersBattery - 3.2 * dt);
      } else if (car.ersMode === 'harvest') {
        ersBoost = 0.975;
        car.ersBattery = Math.min(100, car.ersBattery + 2.8 * dt);
      }

      const delta = 0.022 * pSpeed * tSpeed * wearPenalty * ersBoost * dt;
      const prevT = car.trackT;
      car.trackT = (car.trackT + delta) % 1;
      car.totalProgress += delta;
      // Grid di belakang garis: lintasan pertama setelah start memulai lap 1, belum menyelesaikannya
      if (car.trackT < prevT && car.totalProgress >= 0.5) car.lap = Math.min(this.state.totalLaps + 1, car.lap + 1);

      car.speedKmh = Math.round(298 * pSpeed * tSpeed * ersBoost * wearPenalty);
      car.tyreLife = Math.max(5, car.tyreLife - (TYRE_WEAR[car.tyreCompound] ?? 1.4) * (PACE_WEAR[car.pace] ?? 1) * 0.14 * dt);
      car.fuelKg = Math.max(0.5, car.fuelKg - 0.11 * dt);

      if (car.boxRequested && prevT < 0.87 && car.trackT >= 0.87) {
        car.pitState = 'pit_in';
        car.pitT = 0;
        car.boxRequested = false;
      }
    }
  }

  private stepPit(car: CarSchema, dt: number): void {
    if (car.pitState === 'pit_in') {
      car.pitT += 0.22 * dt;
      if (car.pitT >= 0.52) {
        car.pitT = 0.52;
        car.pitState = 'pit_box';
        this.pitTimers.set(car.id, 2.6);
      }
    } else if (car.pitState === 'pit_box') {
      const rem = (this.pitTimers.get(car.id) ?? 0) - dt;
      this.pitTimers.set(car.id, rem);
      if (rem <= 0) {
        car.tyreCompound = car.nextTyre;
        car.tyreLife = 100;
        car.pitState = 'pit_out';
      }
    } else if (car.pitState === 'pit_out') {
      car.pitT += 0.22 * dt;
      if (car.pitT >= 1.0) {
        car.pitState = 'track';
        car.trackT = 0.085;
        car.totalProgress += 0.21;
        // Jalur pit melewati garis start (0,87 ke 0,085): hitung lap dengan aturan yang sama
        if (car.totalProgress >= 0.5) car.lap = Math.min(this.state.totalLaps + 1, car.lap + 1);
      }
    }
  }
}
