# AGENT.md — stats-display

> **Instruksi implementasi untuk coding agent.** Baca seluruh dokumen sebelum memodifikasi kode. Dokumen ini adalah spesifikasi proyek dan kontrak penerimaan, **bukan** klaim bahwa port Cloudflare Workers atau private stats sudah berfungsi. Jangan meminta pengguna memberikan token, mengaktifkan layanan berbayar, atau memperluas permission tanpa alasan dan persetujuan yang jelas.
>
> **Research baseline:** 7 Desember 2026. Sebelum mengimplementasikan bagian yang bergantung pada kuota, API, atau versi dependency, cek ulang dokumentasi resmi pada bagian **Referensi**. Catat hasil yang berubah di `docs/validation.md`.

## 0. Keputusan tetap / non-negotiables

| Aspek | Keputusan |
|---|---|
| Nama proyek/repo | `stats-display` |
| Pemilik dan pengguna data GitHub | `tetewheroez` (satu akun saja) |
| Visibilitas repository | **Public**, lisensi dan atribusi upstream dipertahankan |
| Basis kode | Fork `stats-organization/github-stats-extended`, **bukan proyek ditulis ulang** |
| Desain | Pertahankan desain, tema, tata letak SVG, API kustomisasi, dan tampilan wizard upstream semaksimal mungkin |
| Target hosting | **Cloudflare Workers Free**, request-driven/serverless, tanpa VPS/always-on process |
| Autentikasi | Tidak ada OAuth login multi-user publik; token milik pemilik hanya sebagai secret server-side |
| Private contributions | **Aggregate-only**: hasil teragregasi yang disetujui boleh tampil publik, **tidak boleh** mengekspos nama/URL repo privat, isi kode, commit detail, path, identifier privat, token, atau data mentah lain |
| Hak akses | **DILARANG** meminta/memakai GitHub classic PAT `repo`, akses `Contents: Write`, `Administration: Write`, atau permission write lain untuk statistik |
| Biaya | Target **Rp0** pada skala pribadi; jangan beralih ke paket berbayar tanpa persetujuan |
| Fitur wajib | GitHub Stats; Top Languages; Contribution Card; Dynamic Badge; npm Stats; Repo Card; Uptime Monitor |
| Sikap jika API tidak cukup | **Fail closed / graceful degrade**: pertahankan fitur publik dan tandai metrik privat sebagai *unavailable*, jangan menaikkan scope izin atau mengarang data |

**Tujuan produk:** tool satu akun yang mengeluarkan gambar SVG dinamis melalui URL agar dapat ditaruh di GitHub README dan website pribadi. Layanan dapat diakses secara publik untuk membaca *kartu yang memang aman dipublikasikan*, tetapi bukan generator statistik multi-user. Jangan membuat fitur atau endpoint yang memproses akun GitHub arbitrary.

### Hal yang JANGAN dilakukan

- Jangan mengganti seluruh renderer/tema asli dengan desain baru atau menyalin hanya screenshot sebagai tiruan. Reuse upstream first.
- Jangan menggunakan situs publik GitHub Stats Extended sebagai backend produksi milik proyek; fork adalah dasar implementasi.
- Jangan meng-commit token ke repo public, build artifact, client bundle, log, URL, SVG, cache publik, fixtures, atau GitHub Actions output.
- Jangan menggunakan OAuth app klasik dengan scope `repo` untuk menyelesaikan masalah private stats.
- Jangan memaparkan endpoint `GET /api/debug`, `GET /api/config`, `GET /api/user-access`, atau endpoint mentah yang dapat mengungkap data/scope/token.
- Jangan menerima URL arbitrer dari pengunjung untuk monitoring/proxy/fetch server-side.
- Jangan mengklaim seluruh private commits terhitung bila GitHub API tidak menyediakan informasi yang sama.
- Jangan menganggap GitHub README/Camo meminta ulang SVG setiap page view; hasil dapat di-cache terpisah.
- Jangan menganggap kompatibilitas Workers Free, waktu CPU, atau quota sebagai kepastian tanpa uji deployment.

---

## 1. Audit upstream lebih dahulu

Sumber: <https://github.com/stats-organization/github-stats-extended> (lisensi MIT). Gunakan branch `release` jika masih direkomendasikan sebagai baseline stabil pada saat implementasi; pin commit SHA dan dokumentasikan SHA tersebut. Branch default yang diinspeksi adalah `master`. Verifikasi status kedua branch saat mulai bekerja.

Struktur upstream yang telah diperiksa:

- `packages/core/src/cards/{stats,top-languages,repo}.ts` — renderer SVG yang **dipertahankan**.
- `packages/core/src/themes/` dan `packages/core/src/common/` — themes/helpers desain.
- `packages/core/src/fetchers/{stats,top-languages,repo}.ts` — fetcher GitHub, area perubahan paling hati-hati.
- `packages/core/src/graphql/contributionsDocument.ts` — konstruksi query `contributionsCollection` per tahun.
- `packages/core/src/api/{index.js,top-langs.js,pin.js}` — adapter API yang memanggil renderer/fetcher.
- `apps/backend/router.js` dan `apps/backend/app.js` — routing Express/Node; **bukan** Worker-native.
- `apps/backend/api/{authenticate.js,user-access.js,...}` — alur akses pengguna lama yang tidak diperlukan untuk instance personal.
- `apps/frontend/` — Astro + React + wizard + dokumentasi; pertahankan visual dan styling.
- `apps/isr-proxy/` — integrasi Vercel, jangan diterapkan ke runtime Cloudflare.
- `package.json`, `pnpm-workspace.yaml` — pnpm monorepo.

**Sangat penting:** upstream melakukan sebagian perhitungan dari GraphQL, sebagian dari REST Search API dan beberapa query repo. Jangan mengganti seluruh hasil menjadi `contributionsCollection.totalContributions` lalu memberi label “Total Commits”; istilahnya berbeda.

### Langkah audit awal wajib

1. Fork upstream ke repo public milik pengguna bernama `stats-display`. Jangan membuat repo tanpa otorisasi/tugas eksplisit pengguna saat agent dijalankan.
2. Catat commit upstream, Node/pnpm versions, lisensi, dependency lockfile, scripts, entrypoints, network fetchers, dan jalur env/token.
3. Jalankan test upstream dan buat **baseline visual golden SVG** untuk `stats`, `top-langs`, `pin` pada beberapa tema (misal default/light/dark/tokyonight). Normalisasi bagian SVG yang nondeterministik sebelum snapshot.
4. Inventaris parameter wizard dan parameter SVG; buat `docs/upstream-compatibility.md` berisi mana yang dipertahankan, berubah, atau ditunda.
5. Klasifikasikan dependensi `node:*`, `process.env`, `axios`, network, file-system, dan output HTML/SVG berdasarkan kompatibilitas Workers. Jangan mengaktifkan `nodejs_compat` sebagai solusi serba guna tanpa pengujian yang membenarkannya.
6. Tetapkan milestone kelayakan: reproduksi SVG dengan **tampilan yang sama** di Worker lokal dan deployed Free. Kalau gagal CPU/bundle/Node dependency, laporkan tepatnya; jangan diam-diam mengganti runtime menjadi VPS/paid.

---

## 2. Arsitektur target

```text
README.md / browser / GitHub Camo
             |
             v
     Cloudflare Worker (HTTP fetch handler)
       |  route -> input validation -> identity guard -> output policy
       |  cache + rate limiting + GitHub/npm fetch adapters
       |  reuse packages/core SVG renderer + added card renderers
       |
       +--> GitHub GraphQL/REST (public / minimum authorized read)
       +--> npm public download API
       +--> D1 (public uptime summaries only)
       |
       +--> SVG / JSON response (no secret/private raw data)

Cloudflare Cron Trigger (scheduled handler, */5 * * * *)
       -> fetch fixed allowlisted uptime targets
       -> D1 latest status + bounded history

Astro static frontend / wizard
       -> public card endpoints only; never receives any GitHub token
```

### Target repo layout (adaptasi in-place, bukan instruksi menghapus upstream)

```text
stats-display/
├── AGENT.md                         # instruksi ini
├── README.md                        # deskripsi, setup, security & attribution
├── LICENSE                          # retain MIT upstream + acknowledgements
├── apps/
│   ├── backend/                     # pertahankan upstream untuk referensi/test migrasi bila perlu
│   ├── frontend/                    # existing Astro wizard, diadaptasi ke single-user
│   └── worker/                      # NEW Worker entry + routes + env types
│       ├── src/
│       │   ├── index.ts             # fetch() and scheduled()
│       │   ├── routes/              # stats, top-langs, contributions, pin, badge, npm, status
│       │   ├── services/            # github, npm, uptime, cache, auth/policy
│       │   ├── security/            # validators, safe SVG, no-leak checks
│       │   └── types.ts
│       ├── wrangler.jsonc           # worker config, without secrets
│       └── .dev.vars.example        # placeholder only
├── packages/
│   ├── core/                         # upstream renderers / themes / fetchers
│   └── shared/                       # OPTIONAL: pure typed utilities
├── migrations/                       # D1 SQL
├── tests/                            # integration, security, visual fixtures
└── docs/
    ├── validation.md
    ├── upstream-compatibility.md
    ├── permissions-matrix.md
    ├── architecture.md
    ├── deploy.md
    └── security.md
```

Keep modifications to `packages/core` minimal. Prefer small adapters/new modules, no large upstream refactor unless necessary and covered by tests. Preserve ability to merge selected upstream fixes later. Do not mandate creation of an unnecessary package or database before its first real use.

### API contracts

All endpoints are **GET-only** publicly, are cacheable only after authorization/output policy checks, and return valid SVG (`Content-Type: image/svg+xml; charset=utf-8`) except JSON endpoint(s) explicitly stated.

| Endpoint | Inputs allowed | Public output policy |
|---|---|---|
| `/api` or `/api/stats` | theme / supported renderer options; `username` only if exactly `tetewheroez`, or omitted | Original GitHub Stats SVG; approved *aggregated* private contribution metric(s) only |
| `/api/top-langs` | theme, layout, `langs_count`, other validated original options | **Public-repo languages only by default**; never publish private-repo language distribution unless a separate explicit owner decision changes spec |
| `/api/contributions` | year/range (bounded), theme/layout | Aggregate contribution count/heatmap only; no private repository identity, event metadata, or link |
| `/api/pin` | repo name from **public allowed list owned by `tetewheroez`**, theme | Public Repo Card only; private repos **forbidden** |
| `/api/badge` | bounded `label`, `message`, `color`, `style` | Sanitized custom SVG badge; no HTML/script or external asset references |
| `/api/npm` | package from configured **allowlist**, period from enum | npm download count/status card (SVG) |
| `/api/status` | optional allowlisted service id + theme | Uptime status SVG only; public-safe name and current status |
| `/api/status.json` | optional allowlisted service id | Minimal public status JSON, never private monitoring URLs unless explicitly approved |
| `/health` | none | Minimal health indicator, no secret/config details |

**Compatibility rule:** Existing supported upstream card URL patterns (`/api`, `/api/top-langs`, `/api/pin`) and theme params should remain functional when safe. On personal-only routes, reject or ignore alternative usernames without querying GitHub. Prefer explicit `400` for mismatched username and `404` for blocked endpoints. Prevent wildcard access from `repo`, `owner`, `role`, `exclude_repo`, and other upstream query params, which could bypass personal-only intent or leak private repositories. Maintain an allowlist of per-route options and hard limits on length/number/format.

### Frontend

- Reuse Astro/React wizard styling, navigation, themes, preview mechanics; add tabs/cards for new features using existing design primitives.
- Username is fixed (`tetewheroez`), not a login flow. Do not build a self-service form for connecting other GitHub accounts.
- Remove/hide OAuth login, private access subscription prompts, account management screens, and endpoints; remove obsolete dependencies only after tests confirm no surviving usage.
- Provide copyable Markdown image URLs and theme previews. State that preview data can be cached by GitHub Camo.
- Preserve upstream attribution and MIT notices, indicate `stats-display` is a modified fork.

---

## 3. GitHub authentication and private-data safety

### Principle: minimum permission, not necessarily maximum detail

Private contributions in GitHub GraphQL `contributionsCollection` can be included with `read:user` where supported, subject to account visibility settings and GitHub API semantics. A *classic PAT with only `read:user`* may be evaluated strictly for aggregate contribution counts **without** granting `repo`; confirm with an actual permission-scoped test and current GitHub documentation. A fine-grained PAT with selected repositories and metadata/contents **read-only** may be evaluated for specific repository queries, **only if needed** and after mapping exact endpoint permissions. Do **not** assume either strategy yields every Extended stats metric.

Important: GitHub GraphQL `contributionCalendar.totalContributions` is contributions (including categories such as commits, issues, and PRs), **not** necessarily the same as total commits. Account privacy settings can affect counts; lack of permission may yield partial or public-only figures. Do not label private inclusive data as complete without verification.

### Required implementation policy

1. Primary public mode works **without any token that grants private-repository access**. GitHub GraphQL requires authentication even for public graph data; use a verified minimal read-only token for GraphQL public queries, or implement a documented public REST-only fallback (which may expose fewer metrics). Never claim the full GraphQL-powered public card works unauthenticated without testing.
2. Read-only aggregate private mode is **opt-in at deployment** via `PRIVATE_AGGREGATES_ENABLED=true` and appropriate **server-side secret**. If token is missing/invalid/permission-denied, return public-only stats or an `unavailable` label rather than asking for write permission.
3. Derive owner identity from trusted Worker env (`GITHUB_USERNAME=tetewheroez`); never from a browser-controlled account/token.
4. Store secrets via Cloudflare Workers Secret bindings. Use `.dev.vars` locally and `.gitignore`; `.dev.vars.example` has names/placeholders only. Do not write secrets in `wrangler.jsonc [vars]`, frontend build variables, GitHub issue text, tests, or docs.
5. Distinguish secrets if needed: `GITHUB_PUBLIC_READ_TOKEN` (minimal token used for authenticated public GraphQL), `GITHUB_READ_USER_TOKEN` (only `read:user`, when verified), and `GITHUB_READONLY_REPO_TOKEN` (fine-grained, selected repos, read-only). Reuse a safe token where its exact scope suffices rather than issuing unnecessary credentials. Names are illustrative; use only mechanisms needed after proof.
6. Do not store PATs in D1, KV, request logs, or cookies. Do not expose credentials in errors, stack traces, request traces, URL params, source maps, or response headers.
7. Prevent private repository identity leakage in all outputs, including SVG `<title>`, `<desc>`, comments, element attributes, hyperlinks, JS strings, labels, frontend responses, metrics, debug logs, caching keys, and error text. SVG is considered **public** because embedding in GitHub README makes it public.
8. Make the **private aggregate fields explicit** in an internal DTO. Proposed safe field: `approvedTotalContributions`. Any private-derived daily heatmap is public per-day aggregate and needs explicit acceptance test confirming that's intended; don't emit detail by repository/day event. Exclude private data from Top Languages and Repo Card by default.
9. Remove/deactivate the upstream database-backed user token/OAuth endpoints in the deployed Worker. Don't simply hide UI while leaving accessible routes.
10. Token rotation and immediate disable path documented. Don't retain fetched raw GitHub private responses in persistent storage; cache only final approved SVG/aggregate DTO after sanitization.
11. Avoid dependency-induced secret leakage: review tracing, telemetry, logs, and exception hooks. Don't add third-party analytics without opt-in.

### Authentication validation matrix (must be executed, not assumed)

| Scenario | Expected |
|---|---|
| Public GitHub data, **no token at all** | Public REST fallback may work with reduced metrics; GraphQL requests require authentication and must fail gracefully |
| Public GitHub data, minimum read-only GitHub token | Public stats GraphQL works if the token/API permissions are valid; **no private repo access** |
| `read:user` token, consent/visibility settings allow | Private contributions may increase aggregate; verify exact field semantics |
| Fine-grained selected-repo read-only token | Only promised repo-level metrics work; others marked unavailable |
| Missing or expired token | No crash, no token printed, no write permission requested |
| Username different from `tetewheroez` | Rejected before any authenticated API call |
| `/api/pin` targets private repo | 404 / unavailable, never disclose existence/name |
| Fetched GraphQL response contains private repo names | Output policy strips them; redaction tests pass |

Create `docs/permissions-matrix.md` containing: metric -> upstream API query -> required GitHub permission -> source link -> validated test result -> public display decision. This is a **blocking acceptance artifact** for private aggregates.

---

## 4. Implementation phases / execution order

Work in small, reviewable commits/PRs. At the end of each phase update `docs/validation.md` with: what ran, what passed/failed, Worker CPU observations, request count, permission test evidence (without tokens), and remaining limitations. Never claim a phase completed on mocks alone.

### Phase 0 — Fork, baseline, legal, audit (P0)

- [ ] Fork original repo; record upstream branch + immutable SHA and preserve MIT LICENSE/attribution.
- [ ] Run install, lint, typecheck, unit tests and as many upstream integration tests as feasible with the pinned dependencies.
- [ ] Save deterministic original SVG golden snapshots for GitHub Stats, Top Languages and Repo Card in at least three themes.
- [ ] Produce dependency/runtime/feature audit, including current GraphQL & REST endpoint map, `process.env` usage, Node-only code, npm deps and token flow.
- [ ] Create a “minimal patch vs upstream” strategy; do not unnecessarily remove upstream files.

**Gate P0:** upstream builds/tests reasonably and baseline visual fixtures are reproducible. If baseline fails for upstream reasons, document precisely rather than hiding.

### Phase 1 — Cloudflare Workers feasibility / original design (P0)

- [ ] Add `apps/worker` using TypeScript/Wrangler and `fetch(request, env, ctx)` handler.
- [ ] Reuse `@stats-organization/github-readme-stats-core` functions for `/api`, `/api/top-langs`, `/api/pin`; adapt `Request`/`Response` without Express.
- [ ] Pass Worker `env` explicitly to configuration/data adapters instead of assuming `process.env` exists.
- [ ] Test and port incompatible HTTP/Node dependencies (e.g., Axios adapters if problematic) minimally.
- [ ] Set fixed username guard and public-only repo allowlist before network calls.
- [ ] Configure static Astro output/assets for deployment; avoid privileged client-side API.
- [ ] Verify public routes serve SVG in Wrangler local preview **and actual Workers Free deployment**; compare SVG snapshots/visual regressions to upstream.
- [ ] Measure p50/p95 response latency, CPU time, size of built script, memory/resource errors, GitHub subrequest count for cold/hot paths. Treat 10 ms CPU limit as a hard constraint.
- [ ] Set appropriate `Content-Type`, SVG CSP/safe SVG policy, and cache headers; verify no token/URLs in output.

**Gate P1:** all 3 original card types render with acceptable fidelity and **actually work on Workers Free**. If this fails, stop and produce blocker report/options; **do not silently change hosting or price**.

### Phase 2 — Personal-only + read-only private aggregates (P0/P1)

- [ ] Remove OAuth/multi-user routes from deployed Worker and adapt wizard to fixed username.
- [ ] Audit upstream `fetchers/stats.ts` and `contributionsDocument.ts` for private-data logic; separate independent public metrics vs private aggregate.
- [ ] Create least-privileged `read:user` proof of concept for `contributionsCollection`; confirm real response, compare public vs authenticated output and label.
- [ ] If desired private figures require repo-level access, test fine-grained PAT with selected repos and **read-only** permissions; never demand classic `repo`.
- [ ] Define per-metric `privateSupported`, `source`, `completeness`, and `visibility` metadata internally.
- [ ] Render aggregate-only safe metrics; for missing data display public-only/unavailable without false totals.
- [ ] Create negative security tests, no-leak tests, and token rotation documentation.

**Gate P2:** no authenticated write scope, no private identity/content exposed, and private aggregate behavior verified or clearly marked unsupported. Users can revoke tokens without breaking public-only cards.

### Phase 3 — Contribution Card (P1)

- [ ] Implement `/api/contributions` with existing themes/fonts/spacing style and only aggregate timeline/count fields approved in Phase 2.
- [ ] Support validated bounded year or date range; default to current contribution year/calendar per GitHub documented semantics.
- [ ] Explicitly label “contributions” vs “commits”; no per-repo or commit-level output.
- [ ] Snapshot visuals/light-dark; test empty history, partial visibility, private disabled, no token.

**Gate P3:** public-safe timeline/count SVG renders with visible attribution of coverage/limitations when appropriate.

### Phase 4 — Dynamic Badge and npm Stats (P1)

- [ ] `/api/badge`: deterministic SVG from sanitized bounded text/known styles; CSS/URL/script/XXE injection tests; align visuals with existing design system.
- [ ] `/api/npm`: use `https://api.npmjs.org/downloads/point/last-month/{package}` and documented periods; only configured package allowlist to prevent arbitrary fetch/proxy abuse.
- [ ] Validate scoped package syntax/encoding, API timeout/rate limits, response schema, cache TTL; mock network failure and oversized payload cases.
- [ ] Add wizard tabs and README examples for both cards.

**Gate P4:** both modules work unauthenticated with safe inputs and appropriate cache behavior; no external paid API.

### Phase 5 — Uptime Monitor (P2)

- [ ] Create D1 schema/migration for `monitored_services` (approved public display names + **owner-configured** HTTPS URLs) and `checks`/last status. Do not expose private endpoints/URLs publicly.
- [ ] `scheduled()` uses `*/5 * * * *` (UTC) and checks only a fixed list of preconfigured targets; no user-input URL, redirects strictly validated/limited, timeout e.g. 5 seconds, concurrency and response size bounded.
- [ ] Define "up" as 2xx–3xx or per-service expected status, with optional specific checks. Distinguish timeout, DNS/TLS/HTTP failures and unknown.
- [ ] Record status, response time, `checked_at`, and (if appropriate) interval rollups; prune raw old checks to stay within Free D1 storage and write limits.
- [ ] `/api/status` returns static-theme SVG derived from last known check. `/api/status.json` returns only approved public fields, and stale/unknown when no recent scheduled check exists.
- [ ] Test scheduled handler locally and deployed Cron; verify GitHub README cache delays mean status is not real-time.

**Gate P5:** scheduled runs succeed without any visitor, database migrations work, status never exposes private URLs, and missing checks fail as `unknown` instead of falsely `up`.

### Phase 6 — Hardening, docs, release (P0 to ship)

- [ ] Complete all unit/integration/security/snapshot/runtime tests, perform real Free-plan smoke checks.
- [ ] Verify deployment rollback, rate limit behavior, stale cache policy, no-leak outputs, secrets replacement.
- [ ] Document the full setup and troubleshooting: account, token scopes, Cloudflare free resources, wrangler deploy, Cron and D1 migrations.
- [ ] Add user-facing caveats: not real time, GitHub Camo caching, private metrics don't reveal repo details, scopes, rate limits, attribution.
- [ ] Provide final `docs/validation.md` with measured metrics and unresolved issues; confirm no paid services required for enabled features.

---

## 5. Caching / performance / rate-limit strategy

1. Use cache on **approved public SVG output** (post-sanitization), never raw privileged API response in public/shared cache. Maintain separate cache identities for public-only vs approved aggregate-private mode, plus version/theme/range.
2. Start with conservative TTLs based on original backend `apps/backend/src/common/cache.js` (upstream defaults for Stats/Top Languages/Pin were 10 hours at audit time), then validate. Example proposed policy: GitHub card 1–10 h; npm 6–24 h; uptime status 60–300 s. **These are proposed values, not upstream guarantees.**
3. Check Cloudflare’s current Workers Cache vs Cache API behavior and pricing before choosing. `caches.default` is local to a data center and should not be assumed global or globally coherent. If a chosen feature is unavailable on Free, use safe HTTP caching or limited D1 persisted summary, not a paid service without approval.
4. Upstream GitHub Camo/image proxy may cache images independently; adding `Cache-Control: no-cache` does **not** guarantee README refresh per view. Explain this in README.
5. GitHub API has primary and secondary limits; many GraphQL queries have complexity limits independent of Worker request quota. Cap query date ranges/pages, use pagination cautiously, retry `403`/`429`/secondary limits with bounded backoff, avoid stampede, obey `Retry-After` / reset.
6. Ensure no more than Free subrequest budget on a single invocation; count D1 and other service invocations separately as per docs. Provide fallback SVG on rate-limit/network failure, but do not cache sensitive failure diagnostics.
7. Do not allow unbounded high-CPU custom SVG inputs, giant text, arbitrary fonts, image fetching, or unrestricted query combinations.

---

## 6. Cloudflare Free budgets (verify again before deploy)

The numbers below were checked against official Cloudflare docs around **2026-12-07**; they are **not** an unlimited resource guarantee.

| Resource | Free limit at research time | Design impact |
|---|---:|---|
| Worker requests | **100,000/day**, reset at 00:00 UTC | Public traffic + scheduled invocations must stay below limit |
| Worker CPU per HTTP request | **10 ms** | Critical feasibility gate for original SVG renderer |
| Worker CPU per Cron invocation | **10 ms** (short interval) | Uptime must minimize CPU, network wait does not count as CPU |
| Worker memory | **128 MB** | Avoid huge GraphQL/DOM/response processing |
| External subrequests | **50/invocation** | Cache and bound upstream calls |
| Concurrent outgoing connections | **6/invocation** | Limit monitor concurrency |
| Cron schedules | Check current Free account quota (historically 5) | One cron trigger is sufficient |
| D1 row reads | **5 million/day** | Index lookup of status by service |
| D1 row writes | **100,000/day** | Keep uptime check count + index-write amplification small |
| D1 total storage | **5 GB Free/account** | Enforce retention |
| D1 individual database | **500 MB Free** | Hard cap per database |

Example: 3 monitors checked every 5 minutes = 288 scheduled invocations/day and 864 service checks/day; D1 row writes may be **higher** than 864 after indexes/rollups. Do not misrepresent 864 service checks as 864 Worker invocations. Test if planned retention/queries fit Free.

Primary external constraints: GitHub rate limits, npm API availability, GitHub account contribution visibility, public image caching by GitHub Camo, and Cloudflare 10 ms Worker CPU. If the renderer fails CPU budget, generate a documented performance/compatibility report rather than proposing unapproved paid hosting.

Official Cloudflare resources: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Worker caching](https://developers.cloudflare.com/workers/cache/).

---

## 7. Configuration and secrets

### Example Worker configuration (illustrative; validate schema with installed Wrangler)

```jsonc
{
  "name": "stats-display",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-07",
  "vars": {
    "GITHUB_USERNAME": "tetewheroez",
    "PERSONAL_ONLY": "true",
    "PRIVATE_AGGREGATES_ENABLED": "false",
    "STATS_CACHE_SECONDS": "3600"
  },
  "triggers": { "crons": ["*/5 * * * *"] },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "stats-display-db",
      "database_id": "REPLACE_WITH_REAL_ID"
    }
  ]
}
```

The above config is a **blueprint**, not a ready-to-deploy working `wrangler.jsonc`; place it in `apps/worker/wrangler.jsonc`, update `main`, static asset config, DB ID, compat date and Wrangler schema based on the actual build. Start with no D1 binding / Cron until Phase 5 if it simplifies earlier phases. Never commit real token values. Do not use `PRIVATE_AGGREGATES_ENABLED=true` until read-only tests and no-leak tests pass.

Example secret setup (operator runs locally, not recorded in repo):

```bash
cd apps/worker
npx wrangler secret put GITHUB_PUBLIC_READ_TOKEN
# Only for tested opt-in private contribution aggregates:
npx wrangler secret put GITHUB_READ_USER_TOKEN
# Only if a verified endpoint actually requires selected-repository read access:
npx wrangler secret put GITHUB_READONLY_REPO_TOKEN
```

Create `.dev.vars.example` with placeholder names only. In `.gitignore`, include `.dev.vars`, `.dev.vars.*` (except `!.dev.vars.example`), `.env*` (except safe examples), and generated sensitive outputs. All credentialed local tests should run with dummy/mocked tokens unless expressly testing actual least-privilege behavior in an isolated development environment.

### Required environment contract

| Variable | Purpose | Visibility |
|---|---|---|
| `GITHUB_USERNAME` | Must always be `tetewheroez` in production | Public config |
| `PERSONAL_ONLY` | Fixed-account guard, true | Public config |
| `PRIVATE_AGGREGATES_ENABLED` | Explicit deployment opt-in | Public config |
| `GITHUB_PUBLIC_READ_TOKEN` | Optional minimal token for authenticated public GitHub GraphQL; without it, any no-token fallback must be documented | **Secret** |
| `GITHUB_READ_USER_TOKEN` | GitHub read:user token, only when necessary and validated | **Secret** |
| `GITHUB_READONLY_REPO_TOKEN` | Optional fine-grained selected-repo read-only token | **Secret** |
| `STATS_CACHE_SECONDS` | Approved output cache TTL | Public config |
| `DB` | D1 binding for uptime | Binding |
| `UPTIME_TARGETS` | Fixed vetted monitor config; consider splitting public name from internal URL | Non-secret config unless target contains confidential data; no exposure |

---

## 8. Testing specification and acceptance criteria

### Test layers

**Unit** (Vitest): query parsing and account guard, themes, sanitization, HTML/SVG injection prevention, validation for repo/package names, contribution aggregation semantics, source/visibility tagging, cache-key separation, D1 status rules, network failures/timeouts.

**Integration** (Miniflare / Cloudflare Workers test harness, or current officially recommended alternative): route -> mocked GitHub GraphQL/REST/npm responses -> SVG, config bindings, D1 migrations, scheduled handler. Test `GET` and rejected methods, 400/404, malformed inputs, no secret in responses.

**Snapshot/visual**: compare three upstream card types to original on representative themes. Match rendering with stable SVG comparisons and screenshots; account for dynamic values/timestamps/font availability. Snapshot added cards separately. Failing visual diffs require explanation or approval.

**Security regression**:

- [ ] `?username=someoneelse` cannot make authenticated requests for that account.
- [ ] Public image endpoints cannot reveal private repository names, private repo URLs, commit messages, branches, source code, or tokens.
- [ ] Mock secrets such as `SECRET_DO_NOT_LEAK_123` are never present in output, logs, snapshots, builds or static assets.
- [ ] No externally reachable authentication/account-management route from upstream.
- [ ] `/api/pin` rejects private repos and names not on public allowlist.
- [ ] `npm`/uptime inputs cannot trigger fetching arbitrary hosts / SSRF.
- [ ] SVG injection payloads (`<script>`, event handlers, data URLs, external references, malicious unicode/long strings) are escaped/rejected.
- [ ] Errors do not render raw GraphQL/REST payloads or identifying private data.
- [ ] Private aggregate cache does not overlap public-only mode; toggling private mode off invalidates/stops private-derived output.
- [ ] No GitHub token with write permissions is used or requested.

**Real deployment validation (mandatory)**: build, deploy Free, `curl` representative card endpoints, test static wizard/assets, test authorized read-only aggregate with consent, run scheduled checks, examine Worker CPU/error logs and D1 usage. Never mark production-ready based only on local simulation.

### Acceptance checklist

- [ ] Repository forked from Extended; upstream license and attributions intact.
- [ ] Cloudflare Worker Free deployment renders original GitHub Stats, Top Languages, and Repo Card with equivalent themes/layouts.
- [ ] Personal-only enforcement server-side: account `tetewheroez` only, no public multi-user OAuth.
- [ ] GitHub private aggregate available only through validated **read-only** mechanism; no repo write scope; unavailable metrics not fabricated.
- [ ] No exposure of private repository identity/contents anywhere in public HTTP responses, card metadata, logs, cache or frontend.
- [ ] All **seven** selected features pass route, functional, validation and visual tests.
- [ ] Badge/npm routes are safe against injection, arbitrary fetch and abuse.
- [ ] Uptime monitor runs via Cron without active visitors; D1 retains bounded history and displays stale/unknown truthfully.
- [ ] Free quota/CPU feasibility measured and documented for representative workload.
- [ ] README includes correct live endpoints, markdown examples, setup, limits, privacy, credits, and data freshness/caching behavior.
- [ ] Deployed secrets not committed or shipped; revocation and failure fallback documented.

### Required handoff to owner

Deliver: updated public GitHub fork, `docs/validation.md` with pass/fail and measured CPU, `docs/permissions-matrix.md`, `docs/security.md`, `docs/deploy.md`, README with runnable examples, migration scripts, tests and CI instructions, and an explicit statement of any incomplete private-stat metric. Do not declare success until the gates above pass. If any gate is blocked, document the smallest safe alternative and preserve functionality already completed.

---

## 9. Example public URLs and README snippets

Examples use a placeholder domain; **do not claim it is deployed**:

```md
![GitHub stats](https://stats.example.com/api?username=tetewheroez&theme=tokyonight)
![Top languages](https://stats.example.com/api/top-langs?username=tetewheroez&theme=tokyonight)
![Contributions](https://stats.example.com/api/contributions?year=2026&theme=tokyonight)
![Public repo](https://stats.example.com/api/pin?username=tetewheroez&repo=PUBLIC_REPO)
![Build badge](https://stats.example.com/api/badge?label=build&message=passing&color=green)
![npm stats](https://stats.example.com/api/npm?package=ALLOWED_PACKAGE)
![Uptime](https://stats.example.com/api/status?service=portfolio)
```

README examples must be updated with actual deployment URL and real allowed resource names after implementation. Public README images can show only the approved aggregate/private-safe data.

---

## 10. Decision log / unresolved validation items

| Item | Working decision | Required proof before saying "done" |
|---|---|---|
| Existing design | Original SVG/renderer preserved | Upstream vs Worker golden visual diff |
| Worker compatibility | Port/adapter, not rewrite | Local + actual Free deployment, CPU <= plan limit |
| Private contributions | GraphQL `contributionsCollection` + minimal `read:user` as candidate | Live read-only permission test + count semantics + visibility settings |
| Fine-grained PAT | Only selected repo, read-only if needed | Permission matrix and endpoint acceptance |
| Total commits | Not interchangeable with contribution total | Verified separate metric, or label public-only/unavailable |
| Top Languages private repos | Excluded | No-leak test incl hidden output metadata |
| Repo Card private repos | Excluded | Rejected by allowlist |
| Uptime | Cron + D1 starting at 5-minute cadence | Scheduler and D1 budget measurements |
| Caching | Public-safe SVG only | Cache key / GitHub Camo / Free plan behavior tests |
| Cost | Free only | Up-to-date dashboard/usage and no paid-only dependency |

---

## 11. Official references / source of truth

**Upstream implementation**

- Repository: <https://github.com/stats-organization/github-stats-extended>
- Quick Start: <https://github.com/stats-organization/github-stats-extended#quick-start>
- Self-host instructions: <https://github-stats-extended.vercel.app/frontend/docs/deploy/>
- Core renderer code: <https://github.com/stats-organization/github-stats-extended/tree/master/packages/core/src/cards>
- Core fetchers: <https://github.com/stats-organization/github-stats-extended/tree/master/packages/core/src/fetchers>
- Backend router: <https://github.com/stats-organization/github-stats-extended/blob/master/apps/backend/router.js>

**GitHub data & auth**

- GraphQL `ContributionsCollection` fields and `read:user` note: <https://docs.github.com/en/graphql/reference/users>
- GitHub GraphQL authentication: <https://docs.github.com/en/graphql/guides/forming-calls-with-graphql>
- GitHub REST fine-grained PAT permissions: <https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens>
- REST API limits: <https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api>
- GitHub profile contributions/visibility: <https://docs.github.com/en/account-and-profile/concepts/contributions-on-your-profile>

**Cloudflare**

- Workers Free limits: <https://developers.cloudflare.com/workers/platform/limits/>
- Workers Free pricing: <https://developers.cloudflare.com/workers/platform/pricing/>
- Secrets: <https://developers.cloudflare.com/workers/configuration/secrets/>
- Cron Triggers: <https://developers.cloudflare.com/workers/configuration/cron-triggers/>
- D1 limits: <https://developers.cloudflare.com/d1/platform/limits/>
- D1 pricing: <https://developers.cloudflare.com/d1/platform/pricing/>
- Workers caching: <https://developers.cloudflare.com/workers/cache/>

**npm**

- Download count endpoint: <https://github.com/npm/registry/blob/main/docs/download-counts.md>

---

## 12. Agent workflow / reporting rules

- **First action**: read this file and upstream README, inspect repo at pinned SHA, write a short implementation plan and open blockers. Do not start by deleting upstream functionality en masse.
- Implement the phases in order, prefer minimal diffs against upstream, keep commits/PRs small and reviewable. Clearly label copied upstream versus new code. Maintain upstream credits.
- Before any token-dependent task, write the proposed exact GitHub scope/permission matrix; do not request a token through chat or paste its value into any tracked file. The owner sets Worker secrets through their own interface.
- Treat private aggregate display as an explicit product choice: only counts approved in this document, and only after verification. The repository itself is public; do not assume it is a private environment.
- Every phase report must include **changes, tests executed, measured limits, security/privacy findings, what remains blocked**, and next safe step.
- If requirements conflict, prioritize: **no private leak / no write permission > design fidelity > Free viability > feature completeness**; explain the tradeoff to the owner instead of relaxing it silently.
- Do not ask for unnecessary extra preferences. If uncertain about a feature detail, implement the least permissive, reversible, explicitly documented choice.

**Definition of done:** The original Extended visual style runs as a stable personal-only suite of seven publicly displayable cards/utilities on Cloudflare Workers Free, with private contributions only as safe verified aggregates and with no write access to GitHub private repositories.
