// Validasi input lobi tanpa dependensi (bisa dites lokal tanpa AWS SDK).
// Sama dengan FE src/core/config.ts (DEFAULT_TOTAL_LAPS / MAX_TOTAL_LAPS).
export const DEFAULT_TOTAL_LAPS = 5;
export const MAX_TOTAL_LAPS = 30;

/** Jumlah lap dari host: bulat 1..MAX_TOTAL_LAPS, input rusak/kosong = default. */
export function sanitizeLaps(raw) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(MAX_TOTAL_LAPS, n) : DEFAULT_TOTAL_LAPS;
}

/** Lap kualifikasi dari host: bulat 1..MAX_QUALI_LAPS, input rusak/kosong = 1. */
export const MAX_QUALI_LAPS = 5;
export function sanitizeQualiLaps(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? Math.min(MAX_QUALI_LAPS, n) : 1;
}

/** Waktu lap (ms) sampai satu jam; selain itu 0 = tanpa waktu. */
export function sanitizeLapMs(raw) {
  return Number.isInteger(raw) && raw > 0 && raw <= 3_600_000 ? raw : 0;
}

/** Hasil kualifikasi bersama: satu waktu per pembalap (indeks = id - 1); selain itu undefined (field tidak disimpan). */
export function sanitizeQuali(raw) {
  return Array.isArray(raw) && raw.length === DRIVER_COUNT ? raw.map(sanitizeLapMs) : undefined;
}

/** Waktu finis (ms, jam server): tidak boleh di masa depan atau lebih tua dari 2 jam. 0 = belum finis. */
export function sanitizeFinishedAt(raw, nowMs) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > nowMs - 7_200_000 ? Math.min(nowMs, n) : 0;
}

/** Grid start bersama: permutasi id pembalap 1..20; selain itu undefined (field tidak disimpan). */
export function sanitizeGrid(raw) {
  const ok = Array.isArray(raw) && raw.length === DRIVER_COUNT && new Set(raw).size === DRIVER_COUNT
    && raw.every((id) => Number.isInteger(id) && id >= 1 && id <= DRIVER_COUNT);
  return ok ? raw : undefined;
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
