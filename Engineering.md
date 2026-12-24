> File ini **identik** di root `pitwall_f1_fe` dan `pitwall_f1_be`. Setiap perubahan dilakukan di kedua salinan.

# Engineering.md — Pitwall F1

## 1. Deskripsi Aplikasi
**Pitwall F1** adalah game simulasi & manajemen balap Formula 1 3D bergaya diorama *low-poly* yang ringan di browser HTML5/WebGL (Three.js), mendukung mode single-player maupun live online multiplayer di AWS dengan prioritas biaya **\$0/bulan (AWS Free Tier)**.

## 2. Alur Penggunaan per Role
- **Player (Team Principal / Strategist)**: Masuk (Google Sign-In / Guest) → pilih mode Offline atau Lobby Online → pantau telemetry & atur pace/ERS/pit stop 2 mobil tim → lihat hasil balapan.
- **Spectator**: Gabung room balap live tanpa slot tim → berpindah 6 preset kamera (`Line`, `Wide`, `Follow`, `Pit`, `Paddock`, `Circuit`).
- **Admin**: Moderasi room, konfigurasi kalender sirkuit, pantau CloudWatch & biaya AWS.

## 3. Data Flow
- **Offline / Fase 1**: Browser memuat konfigurasi sirkuit JSON (`src/engine/circuits/monza.json`) → `CircuitBuilder` membangun geometri prosedural + `InstancedMesh` → `SceneManager` merender pada 60 FPS (`< 40` draw calls).
- **Online (Fase 3)**: Browser ↔ CloudFront/S3 (aset statis) · Browser ↔ Cognito (JWT) · Browser ↔ API Gateway HTTP API + Lambda + DynamoDB · Browser ↔ EC2 `t3.micro` (Caddy SSL + Colyseus + Redis, 10–20 Hz).

## 4. Arsitektur
- **FE (`pitwall_f1_fe`)**: Vite + TypeScript + Three.js (`src/core/`, `src/engine/`, `src/features/`).
  - **Fase 1 (`0.0.2`)**: `src/core/config.ts`, `src/core/logger.ts`, `src/engine/circuits/monza.json`, `src/engine/CircuitBuilder.ts`, `src/engine/SceneManager.ts`, `src/main.ts`, `src/style.css`.
  - **Fase 2 (`0.0.3`)**: `src/engine/RaceSimulation.ts` (20 pembalap, ban S/M/H, BBM, ERS, pit stop adaptif, `Save/Load`), `src/features/hud/RaceHud.ts` (Live Timing, panel 2 pembalap tim, Team Radio, speed `||/1x–64x`), dan `src/core/GamepadController.ts` (dukungan DualShock 4 PS4 via Web Gamepad API).
  - **Mobile & Kamera (`0.0.4`)**: `public/manifest.json` (PWA fullscreen), tombol sentuh ramah jempol (`Touch`, `DRV`/`CAM`/`PACE`/`ERS`/`BOX`), drawer panel HP, `OrbitControls` (mouse rotate/pan/zoom + mobile 1-finger rotate & 2-finger pinch/pan), serta perbaikan overlap HUD & `DoubleSide` aspal trek.
  - **Fase 3 (`0.0.5`)**: `src/services/MultiplayerService.ts` (klien Colyseus `Online`/`Spectate`), interpolasi 60 FPS pada mode Online (`RaceSimulation.ts`), dan clearance check pohon (`CircuitBuilder.ts`).
  - **Fase 4 (`0.0.6`)**: 4 sirkuit skala 1:1 resmi FIA (`monza.json` 5.793 m, `monaco.json` 3.337 m + harbor, `silverstone.json` 5.891 m, `spa.json` 7.004 m), cuaca hujan dinamis + aspal basah, ban `I`/`W`, dan Safety Car.
  - **Trackside & Paddock (`0.0.8`)**: `src/engine/TracksideBuildings.ts` (Race Control Tower, Paddock Club VIP, 10 Team Motorhomes & Logistics Trucks, Medical + Helipad, Podium, 4 Corner Grandstands + Crowd, 3 Sponsor Gantries, 8 Marshal Posts, 40 Light Poles, & Monte Carlo City).
  - Menerapkan **7 Aturan Anti-Lag Semua Laptop**: `devicePixelRatio <= 1.5` + dynamic scaling, `< 40` draw calls, blob shadow default, `MeshLambertMaterial` + `flatShading: true`, zero-allocation render loop, `.dispose()` + `visibilitychange` auto-pause, dan 3 preset kualitas (`ultra-light`, `balanced`, `high`).
- **BE (`pitwall_f1_be` · `0.0.2`)**: `game-server/` (Colyseus `RaceRoom` 10 Hz otoritatif 10 tim × 2 mobil + spectator, `GET /health`, `Dockerfile` + `docker-compose.yml` Redis untuk EC2 `t3.micro` \$0/bln) dan `infra/lib/pitwall-f1-stack.ts` (CDK v2 Free Tier: S3+CloudFront, Cognito, DynamoDB, HTTP API + Lambda `/health`, CloudWatch Alarm).

## 5. Instalasi Tools & Prerequisite
- Node.js `v24.19.0` (`F:\node24\node.exe`, `npm.cmd`, `npx.cmd`)
- Git `2.56.0` (`git`)
- GitHub CLI `2.102.0` (`gh`)
- AWS CLI (`C:\Program Files\Amazon\AWSCLIV2\aws.exe`) — untuk Fase 3+

## 6. Environment & Konfigurasi
| Env | Status | Frontend | Backend |
|---|---|---|---|
| `local` | Aktif (Fase 1) | `http://localhost:5173` (Vite dev) | — |
| `stg` | Aktif (`ap-southeast-3`) | `https://d5aml3nwnf88m.cloudfront.net` | `https://ca9qxzuyli.execute-api.ap-southeast-3.amazonaws.com/health` |
| `prd` | ⚠️ Belum ada (Fase 6) | CloudFront + S3 (`pitwall-f1-prd`) | Stack `pitwall-f1-prd` |

## 7. Build & Deploy
- **FE Local Dev**: `cd F:\Flutter\pitwall_f1_fe; npm.cmd run dev -- --port 5173`
- **FE Typecheck & Build**: `npx.cmd tsc --noEmit; npm.cmd run build`
- **Deploy `stg`/`prd`**: ⚠️ Belum ada (akan ditambahkan pada Fase 0/3 dengan urutan wajib BE dulu, lalu FE).

## 8. Branching, Versi & Alur Kerja
- Kedua repo (`pitwall_f1_fe`, `pitwall_f1_be`) **public** di GitHub (`andrianzulfikar`) dengan syarat wajib nol rahasia di git.
- Dua branch permanen: `main` dan `master` (selalu identik, tanpa commit langsung).
- Alur perubahan: branch kerja (`feat/*`, `fix/*`, `chore/*`) → uji `stg` tanpa commit → ACC Kay → `code-review` & `security-review` → bump versi → commit path eksplisit → PR ke `main` → samakan `master` → catat di Ruflo & Log Operasional.
- Teks pengguna wajib lewat skill `humanizer` tanpa em dash (—) di UI.

## 9. Testing
- **FE**: `npx.cmd tsc --noEmit`, `npm.cmd run build`, dan `npm.cmd test` (`test/simulation.test.ts`, 4/4 lulus).
- **BE**: `cd game-server && npx.cmd tsc --noEmit`.

## 9a. Monitoring & Logging
- **FE**: `src/core/logger.ts` menyediakan logger terpusat (`debug`, `info`, `warn`, `error`) dengan format JSON terstruktur (`appVersion`, `env`, `requestId`, `message`, tanpa PII) serta penangkap global `window.onerror` dan `window.onunhandledrejection`.
- **BE**: ⚠️ Belum aktif (CloudWatch Logs + Alarms → SNS email Kay akan dipasang di CDK pada Fase 0/3).

## 10. Tabel Bug
| # | Tanggal | Versi | Bug | Perbaikan + Tes Regresi |
|---|---|---|---|---|
| — | — | — | Belum ada bug tercatat | — |

## 11. Tabel Versi
| Versi FE | Versi BE | Tanggal | Isi |
|---|---|---|---|
| `0.0.10` | `0.0.5` | 2026-12-21 | Online Paddock Lobby & Invite (`LobbyRoom` + `OnlineLobby`), fix audio di HP, hapus tabrakan tepi trek + batas kecepatan rumput 95 km/j, dan physics tabrakan elastis (lateral + spin yaw). |
| `0.0.9` | `0.0.4` | 2026-12-21 | Onboard T-Cam + spion belakang live, Auto-Landscape mobile, 20 grid box, lampu start FIA, rotasi & belok 4 roda, tabrakan penuh + percikan, Suzuka Figure-8 + jembatan, dan Web Audio F1 V6 Turbo-Hybrid synth + SFX ElevenLabs. |
| `0.0.8` | `0.0.4` | 2026-12-14 | Trackside & Paddock Buildings (`TracksideBuildings.ts`), plus CDK `PitwallF1-stg` live di AWS `ap-southeast-3`. |
| `0.0.7` | `0.0.3` | 2026-12-13 | Fase 5: Hardening (rate-limit Colyseus F1, CloudFront CSP/Headers F2, clamp `deserialize` F3, & 4 unit test simulasi). |
| `0.0.6` | `0.0.2` | 2026-12-13 | Fase 4: 4 sirkuit skala 1:1 FIA (Monza, Monaco, Silverstone, Spa), cuaca hujan, ban `I`/`W`, & Safety Car. |
| `0.0.5` | `0.0.2` | 2026-12-13 | Fase 3: Live Multiplayer Colyseus (10 tim + spectator), AWS CDK Free Tier ($0/bln), interpolasi 60 FPS, & clearance check pohon. |
| `0.0.4` | `0.0.1` | 2026-12-13 | Mobile Touch HUD, `OrbitControls` (mouse + mobile touch), PWA manifest, & fix overlap HUD / aspal trek. |
| `0.0.3` | `0.0.1` | 2026-12-13 | Fase 2: Simulasi strategi ban/BBM/ERS, pit stop adaptif, Telemetry HUD, Save/Load lokal, & dukungan Controller PS4 DualShock 4. |
| `0.0.2` | `0.0.1` | 2026-12-13 | Fase 1: Kerangka repo FE/BE, Engine 3D Three.js, Sirkuit Monza prosedural, 6 kamera, 20 mobil low-poly, & 7 aturan anti-lag laptop. |

## 12. Log Operasional
| Tanggal | Aksi | Env | Repo · versi · commit | Hasil | Task Ruflo |
|---|---|---|---|---|---|
| 2026-12-22 | ACC Kay di stg (Single Player jalan di Galaxy M20, pit & sinkron) lalu temuan code-review diperbaiki (kemudi manual kembali saat pit_out, pit wall tidak tersembunyi, timeout sync 4 dtk, jam server, finish dari pit exit, livery tidak digambar ulang); bump FE 0.0.11 / BE 0.0.5 (infra 0.0.4), commit + PR | stg | FE 0.0.11 · BE 0.0.5 | 23/23 test OK, tsc OK | task-1794210814560-jzh80h |
| 2026-12-22 | Deploy web `stg` `fix/handling_physics`: (1) garasi, pit wall, menara kontrol & podium dipindah dari jalur pit lane/trek (mobil menembus gedung pit); (2) ujung pit lane menyatu sejajar di lajur sisi pit, mobil pemain jalan sendiri ke pintu keluar pit lalu menunggu gas, masuk trek dengan posisi/arah/kecepatan sama (`exitPitLane`, `pitExitLaneOffset`); (3) sinkron online: tabrakan lokal tidak mengubah mobil peer, jeda/percepat waktu diabaikan saat online, frame lambat dipecah sub-langkah (waktu nyata), satu request sync sekaligus, posisi dikirim maju RTT/2, pit peer diekstrapolasi | stg | FE 0.0.10 · working tree | Build & 23/23 test OK, 4 file berubah diunggah (200), semua aset 200, CloudFront invalidated (`I6SKUYMG7Q1I7TL86X1MLM6672`). Susulan: layar putih Single Player di Galaxy M20 — `taperBox` memberi t≈-1e-17 → `Math.sqrt` negatif = NaN di 20 sasis mobil (GPU Mali gagal render); t di-clamp 0..1, 0 peringatan NaN, deploy ulang | fix/handling_physics |
| 2026-12-21 | Deploy CDK `PitwallF1-stg` branch `fix/multiplayer_sync`: lambda lobby `/lobby/sync` simpan & kembalikan `pitState`, `pitT`, `updatedAt` + `serverNow`; `/lobby/room` simpan `startedAt` saat started; `/lobby/state` kembalikan `startedAt` + `serverNow` | stg | BE working tree di atas feat/online_lobby_invite | OK: `npm run deploy:stg` sukses, probe `/lobby/sync` & `/lobby/state` berisi field baru, menunggu uji Kay | task feat/english_version |
| 2026-12-21 | Deploy web `stg` sinkron multiplayer (di atas `fix/handling_physics`, butuh BE `fix/multiplayer_sync`): jam server (offset RTT terkecil), hitung mundur disamakan ke `startedAt` host, posisi peer diproyeksikan (dead reckoning dari `updatedAt` + maju sesuai kecepatan tiap frame, snap >60 m), status pit peer ikut sinkron, slot grid urut sessionId + mobil AI di kotak itu ditukar | stg | FE 0.0.10 · BE fix/multiplayer_sync (working tree) | Build & 21/21 test OK, seluruh `dist` di-sync, semua aset 200, CloudFront invalidated (`I9CBMPG1XTR4UVAD77RFIFMC35`), menunggu uji Kay (2 HP) | task feat/english_version |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics` (5 perbaikan): (1) kecepatan tidak lagi dibulatkan per frame (di 60 fps akselerasi kecil di rumput hilang → mobil diam tak bisa jalan); (2) pit masuk/keluar memakai ujung pit lane asli per sirkuit (`pitEntryT`/`pitExitT` dari geometri, dulu 0.87/0.085 tetap → keluar dekat pintu masuk), laju pit 80 km/h nyata; (3) bangunan yang menimpa aspal disembunyikan (`removeStructuresOnTrack`: Suzuka 9, Monaco 6, Spa 5, Monza 4, Silverstone 4); (4) tikungan: ban tidak lagi menarik penuh ke dalam saat setir lurus, grip jenuh 0.88, kelengkungan 800 sampel; (5) lobby HTTP: tamu menandai room lewat heartbeat, host melihat "{nama} telah bergabung ke room ini" + tombol baris room jadi Mulai Balapan | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 18/18 test OK (tes tikungan gagal di rumus lama), seluruh `dist` di-sync, semua aset 200, CloudFront invalidated (`I9Y3SI2EPEMH6FQK207IQCFFVJ`), menunggu uji Kay | task feat/english_version |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics`: mobil pemain tidak bisa jalan dari rumput (hambatan tetap 22 km/h/s ≥ dorongan di kecepatan rendah → 0 km/h). Hambatan kini sebanding kecepatan (`GRASS_DRAG_PER_S` 0.11) + tes regresi (gagal di kode lama, lulus di kode baru) | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 15/15 test OK, seluruh `dist` di-sync, semua aset 200, CloudFront invalidated (`I8QPILY22GL9689HFM3PGWQH0L`), menunggu uji Kay | task feat/english_version |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics`: grip rumput tidak lagi licin total, kini 45% grip aspal di kecepatan sama (`GRASS_GRIP_RATIO`, menggantikan `GRASS_MU` 0.35 g) | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 14/14 test OK, seluruh `dist` di-sync, semua aset 200, CloudFront invalidated (`IDKWMJ9QHN5PZP1M0I0P3YF9TQ`), menunggu uji Kay | task feat/english_version |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics`: perbaikan mobil tertahan di pit box (cek unsafe release ikut menghitung mobil yang diam di box sehingga dua mobil saling menahan selamanya); kini hanya mobil yang melaju di pit lane yang dihitung, tahanan maks 3 detik, + tes regresi | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 14/14 test OK, seluruh `dist` di-sync, semua aset 200, CloudFront invalidated (`I4L6JWWLFLQI92Y4WE390NFDLM`), menunggu uji Kay | task feat/english_version |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics`: bodi mobil lebih aerodinamis (hidung lancip, sidepod coke-bottle, airbox + sirip hiu, flap + endplate sayap) lewat `taperBox`, UV livery tetap | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 13/13 test OK, seluruh `dist` di-sync, semua aset 200, CloudFront invalidated (`I6B1DYJ7GFJLJWV0J4EVEUMHPF`), menunggu uji Kay | task feat/english_version |
| 2026-12-21 | INSIDEN stg: menu Single/Multiplayer tidak merespons sejak deploy livery karena chunk `assets/three-Cqn9Uthk.js` (hash berubah) tidak ikut diunggah → modul utama gagal dimuat. Perbaikan: unggah chunk yang hilang, cek semua aset `index.html` = 200. Pencegahan: setiap deploy mengunggah seluruh `dist/assets` | stg | FE 0.0.10 · working tree di atas 578c022 | OK: tap Single Player diverifikasi via headless Chrome (viewport HP) di stg | task feat/english_version |
| 2026-12-21 | Deploy web `stg` versi bahasa Inggris (tombol ID/EN, `src/core/i18n.ts`, terjemahan otomatis DOM + `t()`), ditumpuk di atas `fix/handling_physics` | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 13/13 test OK, S3 200, CloudFront invalidated (`I3P9QYN8SO1VIS7K43YRWZWMS3`), menunggu uji Kay | task feat/english_version |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics`: livery/skin prosedural untuk 20 mobil (pola per tim, aksen, nomor balap) | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 12/12 test OK, S3 200, CloudFront invalidated (`IAJTWY98MQJCJM9P6QYYYP4ZOI`), menunggu uji Kay | `task-1797842…` |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics`: fisika rumput (gesek 0.35 g tanpa downforce, lingkaran gesek rem/traksi, hapus batas 95 km/h), kamera default 3rd Person, manual mati otomatis saat ke pit ("Menuju Pit Otomatis") | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 12/12 test OK, S3 200, CloudFront invalidated (`I9TUZ60UMKGTAHDHYHZXF5AIK6`, `I1CM8H68JXDA2SA3YS0AA27AEZ`), menunggu uji Kay | `task-1797842…` |
| 2026-12-21 | Generate SFX rem baru ElevenLabs (`brake_loop.mp3`, 10 kredit) + volume rem dinaikkan, deploy web `stg` | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 11/11 test OK, S3 200, CloudFront invalidated (`IDLC7WA35JQNSIKOQA0C2X3U5X`), menunggu uji Kay | `task-1797842…` |
| 2026-12-21 | Generate 2 SFX ElevenLabs (`kerb_rumble.mp3`, `tyre_squeal.mp3`, sound-effects v3, 20 kredit) + deploy web `stg` memakai SFX baru | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 11/11 test OK, S3 200, CloudFront invalidated (`I9H1T908MRDUH2LUCGQR46YFQ7`), menunggu uji Kay | `task-1797842…` |
| 2026-12-21 | Deploy ulang web `stg` `fix/handling_physics`: setir progresif, grip kompon/suhu ban + kerb, audio rem/decit ban/kerb kontinu, kamera 3rd Person, siang/sore/malam | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 11/11 test OK, S3 200, CloudFront invalidated (`I1XUVHLXII2I1RKUZI250URLFI`), menunggu uji Kay | `task-1797842…` |
| 2026-12-21 | Deploy ulang web `stg` `fix/handling_physics`: hapus auto-lurus setir (tanpa redaman lateral & CORNER_ASSIST 0), suara tabrakan hanya untuk mobil sendiri | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 9/9 test OK, S3 200, CloudFront invalidated (`I5JFEGT4LEU73PKGKZGKXTH7P5`), menunggu uji Kay | `task-1797842…` |
| 2026-12-21 | Deploy ulang web `stg` `fix/handling_physics`: tombol tahan pakai pointer capture + area tekan diperluas, spion kanan ke tepi kanan, gambar spion di dalam bingkai | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 8/8 test OK, S3 200, CloudFront invalidated (`I7MAQ9K86LQP8GSGXZOEG81NJH`), menunggu uji Kay | `task-1797842…` |
| 2026-12-21 | Deploy web `stg` `fix/handling_physics` (grip/curvature handling, AI corner braking), menunggu uji Kay | stg | FE 0.0.10 · working tree di atas 578c022 | Build & 8/8 test OK, S3 upload 200, CloudFront invalidated (`I3UN9O9XKSAM4W459Z55BKJ66L`) | `task-1797842…` |
| 2026-12-21 | ACC Kay + deploy web `stg` `feat/online_lobby_invite` (Online Lobby & Invite, mobile audio, grass limit, elastic crash physics) | stg | FE 0.0.10 · BE 0.0.5 | Build & 4/4 test OK, CloudFront invalidated (`ID9XIAJZZCAYADJPI0FHQ6U7MC`), PR dibuka | `#task-online-lobby-invite` |
| 2026-12-21 | ACC Kay `v0.0.9` (Onboard T-Cam, spion live, Auto-Landscape, roda, tabrakan, Suzuka, Web Audio V6 synth + ElevenLabs SFX) & deploy FE ke S3/CloudFront `stg` | stg | FE 0.0.9 · BE 0.0.4 | Build & 4/4 test OK, CloudFront 200 (`I6W52O91SIEH7NCSVS56I51548`), PR dibuka | `#task-1797212472273-pitcam` |
| 2026-12-14 | ACC Kay Trackside Buildings + upload FE `0.0.8` ke S3/CloudFront `stg` + commit PR #6 | stg | FE 0.0.8 · BE 0.0.4 | Build & 4/4 test OK, CloudFront invalidated, PR dibuka | `#task-1797168924869-pitbld`, `#task-1797166274189-pitstg` |
| 2026-12-13 | Deploy CDK `PitwallF1-stg` (`ap-southeast-3`) + upload FE S3/CloudFront | stg | FE 0.0.7 · BE 0.0.3 (working tree) | OK: CloudFront 200, `/health` 200, menunggu ACC Kay | `#task-1797166274189-pitstg` |
| 2026-12-13 | ACC Kay Fase 5 Hardening (F1–F4 + unit test), bump FE `0.0.7` / BE `0.0.3`, commit & buka PR ke `main` | local | FE 0.0.7 · BE 0.0.3 | Build OK, 4/4 test lulus, PR dibuka | `#task-1797165572255-pitf5` |
| 2026-12-13 | ACC Kay Fase 4 (4 sirkuit 1:1 FIA, hujan, ban I/W, Safety Car), bump FE `0.0.6`, commit & buka PR ke `main` | local | FE 0.0.6 · BE 0.0.2 | Build OK, PR dibuka | `#task-1797164079243-pitf4` |
| 2026-12-13 | ACC Kay Fase 3 Multiplayer + CDK Free Tier, bump FE `0.0.5` / BE `0.0.2`, commit & buka PR ke `main` | local | FE 0.0.5 · BE 0.0.2 | Build FE/BE OK, `/health` & WebSocket teruji, PR dibuka | `#task-1797162912272-pitf3` |
| 2026-12-13 | ACC Kay Mobile Touch HUD + `OrbitControls`, bump FE `0.0.4`, commit & buka PR ke `main` | local | FE 0.0.4 · BE 0.0.1 | Build OK, PR dibuka | `#task-1797161707070-pitmob` |
| 2026-12-13 | ACC Kay Fase 2 + PS4 Controller, bump FE `0.0.3`, commit & buka PR ke `main` | local | FE 0.0.3 · BE 0.0.1 | Build OK (~132.1 kB gzip), PR dibuka | `#task-1797160842882-pitf2` |
| 2026-12-13 | ACC Kay, commit Fase 1, & samakan `master == main` | local | FE 0.0.2 · BE 0.0.1 | ACC OK, build lulus (126.3 kB gzip), `master == main` | `#task-1797158922019-pitf1a` |
| 2026-12-13 | Build FE Fase 1 (`tsc --noEmit && vite build`) + preview dev `localhost:5173` | local | FE 0.0.2 · BE 0.0.1 (working tree) | Build OK (126.3 kB gzip), `Engineering.md` identik, menunggu ACC Kay | `#task-1797158922019-pitf1a` |
| 2026-12-13 | Inisialisasi repo lokal FE/BE & implementasi Fase 1 (working tree) | local | FE 0.0.2 · BE 0.0.1 (uncommitted) | Sedang dibangun & diuji lokal | `#task-1797158922019-pitf1a` |
