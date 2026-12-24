# Changelog — pitwall_f1_be

Bug fixes only: security vulnerabilities, production incidents, logic errors,
crashes, wrong values/config, race conditions, silent failures. Feature work,
refactors, and performance-only changes are not listed here.
Reverse-chronological, headings `## BE X.Y.Z (YYYY-MM-DD)`.

## BE 0.0.8 (2026-12-24)
- **`/health` selalu menampilkan versi 0.0.2.** Akar masalah: versi ditulis tetap di kode CDK, sehingga tidak ikut naik saat bump. Perbaikan: versi dibaca dari `package.json`, juga di `game-server`. Tes regresi: `infra/test/health.test.mjs`.

## BE 0.0.7 (2026-12-24)
- **Room hilang saat tamu keluar, dan tamu bisa menimpa room host.** Akar masalah: `/lobby/leave` dan `/lobby/room` tidak memeriksa siapa pemilik room. Perbaikan: LobbyFn hanya menerima penulisan dan penghapusan dari `hostSessionId` (room kedaluwarsa boleh dipakai ulang). Tes regresi: `infra/lambda/lobby/rooms.test.mjs`.

## BE 0.0.6 (2026-12-24)
- **Jumlah lap room tidak disimpan di server, sehingga pemain bisa memakai jumlah lap berbeda.** Perbaikan: `totalLaps` disimpan di room dan dibatasi 1 sampai 30 (`sanitize.mjs`). Tes regresi: `infra/lambda/lobby/lobby.test.mjs`.
- **Melewati garis start pertama kali dihitung satu lap di `RaceRoom`.** Perbaikan: aturan garis start disamakan dengan simulasi FE.
- **Mobil yang masuk pit kehilangan satu lap di `RaceRoom`.** Akar masalah: jalur pit melewati garis start tanpa menambah lap. Perbaikan: lap ditambah saat keluar pit.

## BE 0.0.5 (2026-12-22)
- **Posisi pemain online dan hitung mundur start tidak sinkron.** Akar masalah: `/lobby/sync` tidak mengirim waktu server, status pit, maupun waktu data diterima, dan room tidak menyimpan waktu start. Perbaikan: `serverNow` di respons lobby & sync, `startedAt` di room, `pitState`/`pitT`/`updatedAt` per peer (tervalidasi & di-clamp).

## BE 0.0.3 (2026-12-13)
- **Security (review F1, F2): Klien WebSocket dapat mengirim spam command tanpa batas dan distribusi CloudFront belum menyertakan header CSP/`X-Frame-Options`.** Akar masalah: `RaceRoom.handleCommand` belum memiliki rate-limit dan `CloudFront.Distribution` belum memasang `ResponseHeadersPolicy`. Perbaikan: menambahkan rate-limit 10 command/detik per klien, CORS `ALLOWED_ORIGIN` + limit JSON `16kb`, serta `ResponseHeadersPolicy` (`X-Frame-Options: DENY`, `nosniff`, HSTS, CSP).
