# Changelog — pitwall_f1_be

Bug fixes only: security vulnerabilities, production incidents, logic errors,
crashes, wrong values/config, race conditions, silent failures. Feature work,
refactors, and performance-only changes are not listed here.
Reverse-chronological, headings `## BE X.Y.Z (YYYY-MM-DD)`.

## BE 0.0.3 (2026-12-13)
- **Security (review F1, F2): Klien WebSocket dapat mengirim spam command tanpa batas dan distribusi CloudFront belum menyertakan header CSP/`X-Frame-Options`.** Akar masalah: `RaceRoom.handleCommand` belum memiliki rate-limit dan `CloudFront.Distribution` belum memasang `ResponseHeadersPolicy`. Perbaikan: menambahkan rate-limit 10 command/detik per klien, CORS `ALLOWED_ORIGIN` + limit JSON `16kb`, serta `ResponseHeadersPolicy` (`X-Frame-Options: DENY`, `nosniff`, HSTS, CSP).
