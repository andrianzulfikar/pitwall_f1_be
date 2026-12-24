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
