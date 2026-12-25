// Validasi input lobi tanpa dependensi (bisa dites lokal tanpa AWS SDK).
// Sama dengan FE src/core/config.ts (DEFAULT_TOTAL_LAPS / MAX_TOTAL_LAPS).
export const DEFAULT_TOTAL_LAPS = 5;
export const MAX_TOTAL_LAPS = 30;

/** Jumlah lap dari host: bulat 1..MAX_TOTAL_LAPS, input rusak/kosong = default. */
export function sanitizeLaps(raw) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(MAX_TOTAL_LAPS, n) : DEFAULT_TOTAL_LAPS;
}

/** Waktu finis (ms, jam server): tidak boleh di masa depan atau lebih tua dari 2 jam. 0 = belum finis. */
export function sanitizeFinishedAt(raw, nowMs) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > nowMs - 7_200_000 ? Math.min(nowMs, n) : 0;
}

/** Sama dengan CircuitId di FE src/engine/circuits/index.ts. */
const CIRCUITS = new Set([
  'monza', 'monaco', 'silverstone', 'spa', 'suzuka', 'redbullring',
  'interlagos', 'hungaroring', 'barcelona', 'shanghai', 'singapore', 'bahrain',
]);
const WEATHERS = new Set(['dry', 'light', 'heavy']);
const TIMES_OF_DAY = new Set(['day', 'afternoon', 'night']);
const DRIVER_COUNT = 20;

const oneOf = (allowed, fallback) => (raw) => (typeof raw === 'string' && allowed.has(raw) ? raw : fallback);
export const sanitizeCircuit = oneOf(CIRCUITS, 'monza');
export const sanitizeWeather = oneOf(WEATHERS, 'dry');
export const sanitizeTimeOfDay = oneOf(TIMES_OF_DAY, 'day');

/** Pembalap pilihan pemain 1..20; 0 = belum memilih (juga untuk klien lama). */
export function sanitizeDriverId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= DRIVER_COUNT ? n : 0;
}
