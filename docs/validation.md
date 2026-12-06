# Validasi lokal stats-display

6 Desember 2026 UTC. Audit dan preview dilakukan dari checkout sementara GitHub Stats Extended `release` commit `63d509a35e951344ca4d893859f7e8be67a4e8e2`. Spesifikasi, laporan audit, dan pemeriksa SVG kemudian dibawa ke branch kerja lokal dari commit yang sama pada fork. [Baseline upstream](https://github.com/stats-organization/github-stats-extended/tree/63d509a35e951344ca4d893859f7e8be67a4e8e2)

## Hasil

| Pemeriksaan                           | Hasil                                                                                                                                                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Instalasi dalam checkout audit        | `pnpm install --frozen-lockfile --ignore-scripts` lulus dengan Node `24.22.2` dan pnpm `12.14.0` sesuai `packageManager` upstream. SHA-256 lockfile `b6db4ba7e8c46d3047e91f169c56c217a5ec9e01e3eb69f6b842c04341c410f6`. |
| Build core dan Astro, lint, typecheck | Semua lulus. Turbo dijalankan dengan `--env-mode=loose` dan `XDG_CONFIG_HOME` yang bisa ditulis agar Astro dapat menyimpan config lokal.                                                                                |
| Unit dan integrasi lokal upstream     | 838 tes lulus di 43 berkas. Supertest memerlukan akses loopback untuk 12 tes HTTP. E2E browser dan suite yang bergantung pada Vercel Preview berada di luar hasil ini.                                                  |
| SVG acuan                             | Sembilan SVG valid sebagai XML. Tiga kartu (`/api`, `/api/top-langs`, `/api/pin`) × tiga tema (`default`, `dark`, `tokyonight`) cocok byte demi byte di Node dan Wrangler.                                              |
| Total kontribusi simulasi             | Mengubah total `120` menjadi `155` hanya mengubah angka pada baris `Total Contributions` dan deskripsi aksesibilitas. `Total Commits` dan bagian SVG lainnya cocok byte demi byte pada ketiga tema.                     |
| Repo Card dengan data GitHub asli     | Metadata publik `TetewHeroez/stats-display` dari satu REST GET tanpa token menghasilkan HTTP 200 dan berhasil dirender di Node. Snapshot memakai data fiktif yang stabil.                                               |
| GraphQL tanpa token                   | Permintaan baca sederhana untuk akun proyek menghasilkan HTTP 403. Pemeriksaan akses baca minimum dan kontribusi privat asli belum dijalankan.                                                                          |

## Preview Workers

Wrangler `4.171.0`, `--local`, tanggal kompatibilitas `2026-12-06`. Bundle pengembangan untuk ketiga renderer dan fixture berukuran 253.328 byte. Handler fixture mengirim SVG dengan `Content-Type: image/svg+xml; charset=utf-8`, `Cache-Control: no-store`, dan 0 subrequest eksternal. Bundle ini mencakup renderer dan data simulasi. Adapter data dan wizard produksi masih perlu diuji.

| Rute             | p50 lokal | p95 lokal |
| ---------------- | --------: | --------: |
| `/api`           |  22,90 ms |  45,78 ms |
| `/api/top-langs` |  23,13 ms |  51,48 ms |
| `/api/pin`       |  22,73 ms |  42,60 ms |

Angka diukur dari awal permintaan HTTP loopback sampai semua byte respons dibaca, dengan 30 sampel per rute setelah 5 pemanasan. CPU layanan Cloudflare, latensi produksi, penggunaan memori, dan jumlah subrequest adapter live menunggu pengukuran di Workers Free. Dokumen Cloudflare yang diperiksa mencantumkan 10 ms CPU per request, 50 subrequest eksternal per invokasi, dan batas bundle 64 MiB sebelum kompresi. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

## Menjalankan kembali pemeriksaan

Taruh [`tests/upstream-svg`](../tests/upstream-svg) di root checkout upstream atau fork supaya skrip bisa memuat renderer yang dibangun dari `packages/core/`. Dari root checkout tersebut, jalankan Node 24 dan pnpm dari `packageManager` upstream.

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build:packages
node tests/upstream-svg/check.mjs
```

Untuk membandingkan respons Workers, jalankan preview fixture di loopback.

```bash
WRANGLER_SEND_METRICS=false npx --yes wrangler@4.171.0 dev tests/upstream-svg/worker.mjs \
  --local --ip 127.0.0.1 --port 8794 --compatibility-date 2026-12-06
```

Dari terminal kedua di checkout yang sama, jalankan `node tests/upstream-svg/check.mjs --preview http://127.0.0.1:8794`. Pembuatan ulang snapshot hanya diperlukan saat sengaja mengganti baseline.

## Status tahap berikutnya

Setelah pemilik menyelesaikan perubahan di GitHub, REST mengonfirmasi `TetewHeroez/stats-display-planning` mempertahankan ID repo lama `1486026083`. `TetewHeroez/stats-display` adalah fork publik dengan parent `stats-organization/github-stats-extended`. Branch `release` di fork menunjuk ke SHA baseline, dan branch default GitHub adalah `master`. Branch kerja `stats-display-work` dibuat secara lokal dari `origin/release`. Branch `main` lokal mengikuti `planning/main`. [Fork proyek](https://github.com/TetewHeroez/stats-display) · [Repo perencanaan](https://github.com/TetewHeroez/stats-display-planning)

Tahap berikutnya adalah menyiapkan adapter data dan guard akun untuk kartu publik dengan baseline SVG yang sama. Uji agregat privat memerlukan [validasi izin dan cakupan](permissions-matrix.md). Push, deploy, dan pengukuran layanan Free menunggu persetujuan pemilik.
