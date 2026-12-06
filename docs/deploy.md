# Preview dan deploy stats-display

Worker melayani tiga kartu publik dan wizard Astro dari proyek yang sama. Build tetap memakai Node 24, pnpm yang dipin di `package.json`, dan Wrangler yang dipin di workspace Worker.

## Preview dari checkout fork

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm build:worker
pnpm dev:worker
```

Wizard tersedia di `http://localhost:8787/frontend/`. `pnpm build:worker` membangun core upstream dan menaruh wizard di `apps/worker/build/frontend`. Ulangi build ini setelah mengubah wizard atau core. Konfigurasi Wrangler menunjuk ke direktori aset `apps/worker/build`.

```bash
curl -fsS http://localhost:8787/health
curl -fsS 'http://localhost:8787/api?theme=tokyonight' -o /tmp/stats-display-stats.svg
curl -fsS 'http://localhost:8787/api/top-langs?layout=compact' -o /tmp/stats-display-langs.svg
curl -fsS 'http://localhost:8787/api/pin?repo=stats-display' -o /tmp/stats-display-pin.svg
```

`apps/worker/project.json` menentukan repo publik yang muncul di wizard dan diterima Repo Card. `GITHUB_USERNAME` di `apps/worker/wrangler.jsonc` harus cocok dengan akun proyek. `STATS_CACHE_SECONDS` mengatur umur cache SVG sukses. Nilai awalnya satu jam. Data berasal dari REST publik GitHub, dengan batas permintaan per IP serta batas pencarian yang diterapkan GitHub. [Batas GitHub REST](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

## Pengujian Workers Free

Periksa bundle dan direktori aset tanpa upload.

```bash
WRANGLER_SEND_METRICS=false pnpm --filter=./apps/worker exec wrangler deploy --dry-run
```

Untuk pengujian cloud, operator yang memiliki akses ke akun Workers Free dapat memeriksa akunnya dengan `wrangler whoami`, lalu menjalankan `pnpm --filter=./apps/worker exec wrangler deploy` dari root setelah build. Gunakan URL yang dikeluarkan Wrangler untuk mengulang smoke test ketiga kartu dan wizard. Ukur CPU dan latensi dari dashboard atau logs Workers, dengan sampel cache miss serta cache hit untuk setiap kartu. [Dokumentasi Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/) · [Batas Workers Free](https://developers.cloudflare.com/workers/platform/limits/)

Status deploy dan hasil pengukuran dicatat di [docs/validation.md](validation.md). Bila GitHub mengembalikan batas akses atau gagal merespons, Worker menampilkan SVG status 503 dengan `Retry-After`. Setelah deploy, URL Markdown yang disalin oleh wizard memakai domain yang sedang melayani wizard. GitHub Camo dapat menyimpan gambar lebih lama dari cache Worker. [GitHub Camo](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls)
