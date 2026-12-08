# Token Launch Radar — entry make.fun `token-radar-01`

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/OWNER/REPO/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/OWNER/REPO/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

> **Status submit 2026-12-08 ~09:35 WIB: BELUM TERKIRIM — submit ditolak pra-upload
> (exit 1, nothing uploaded), check `freshness_missing`: root commit repo ini
> (`7b88b04…`) bukan beacon root drand (tidak ada `.makefun/freshness.json`);
> repo tidak dimulai dengan `makefun init`. Perlu keputusan parent/user
> (rebuild history ber-anchor vs jalur GitHub). BUKAN karena fee (fee $0)
> atau karena kode/transkrip:
> `check --worktree --transcripts` ALL PASS (`ok: True`, 0 failed) —
> `thinking_reproduces` 83,0% (1511/1819 baris) setelah `data/sample-snapshot.json`
> (file generated, 4198 baris) dikeluarkan dari entry dan diregenerasi saat build
> (`npm run build` = `gen-sample` + `main.ts`; commit `a6998fec`).
> Bundle: `submission/evidence/bundle-token-radar.tar.gz` (1.102.277 byte,
> 9 sesi, 23 usage record priced; 2 sesi tanpa usage row karena turn-nya belum
> selesai, termasuk sesi submit ini). Gate lokal 7/7, deterministik, dossier
> cocok byte-for-byte. Deadline: **Sen 14 Des 2026 17:00 WIB**.
>
> **CATATAN:** ganti `OWNER`/`REPO` pada badge di atas dengan owner dan nama
> repo GitHub yang sebenarnya setelah repo dibuat (lihat "Cara submit"
> langkah 2) — badge dengan placeholder tidak lolos check `repo_readme`.

## Bounty

| | |
|---|---|
| **Bounty** | [Build the best token launch radar](https://make.fun/bounty/token-radar-01) (`token-radar-01`) |
| **Total hadiah** | **$1.325 USDC** — 10 tempat dibayar |
| **Pembagian** | Juara 1 **$1.000** · juara 2–5 masing-masing **$50** · juara 6–10 masing-masing **$25** |
| **Deadline** | **Senin, 14 Desember 2026, 17:00 WIB** (10:00 UTC) |
| **Escrow** | $1.325 USDC sudah dikunci di escrow Solana sejak 14 Nov 2026 (`HD6as9UHeN5RwtzgmWmBWbdTaYtTXGNjfXag3Rgby8Rf`) — pemenang klaim dari escrow setelah hasil diumumkan |
| **Penilaian** | Juri AI membandingkan dashboard berpasangan (pairwise); entry diranking by seberapa sering dipilih. 10 teratas berbagi hadiah. Pemenang juga difitur di situs/post make.fun |
| **Batas submit** | Maks 5x/hari, 10x total; submit terakhir sebelum deadline = entry final |

## Apa yang dibangun

Dashboard web statis (tanpa jaringan) yang meranking **protokol DeFi yang belum
punya token** berdasarkan nilai implied peluncurannya, lengkap dengan
**probabilitas naik 5x dalam 30 hari** (`P(5x · 30d)`) per protokol.

- **Board:** 198 protokol pre-token teranking (syarat minimal 100 baris),
  40 di antaranya watchlist (TVL ≥ $50M) — semuanya ter-cover.
- **Detail per protokol:** breakdown model, 3 komparator live-token terdekat,
  dan farm plan 6 langkah dengan estimasi biaya (gas) + waktu.
- **Filter & sort:** cari, filter kategori/chain/TVL minimum, watchlist-only,
  sort by radar score / P(5x) / implied / launch odds / TVL. Deep link:
  `#detail=<slug>`, `#filter=category:<nama>` / `chain:<nama>`, `#sort=<field>`.
- **Visualisasi (tanpa library/CDN):** scatter log–log TVL vs market cap dengan
  garis fit, dan bar chart median mcap/TVL per kategori — keduanya dihitung
  dari snapshot, bukan hardcoded.
- **Top 5x bets:** strip 5 protokol dengan P(5x · 30d) tertinggi.

### Model — "radar-6" (semua di-fit dari snapshot, bukan dari nama protokol)

```
implied  = exp(a + b·ln(TVL)) × catAdj × growth × maturity × breadth
expected = implied × launch_odds            ← radar score (sort default dashboard)
P(5x,30d) = (1 − (1 − launch_odds)^(30/365)) × (1 − Φ((ln5 − 0,15)/1,15)) × growthAdj
```

- `a, b` = regresi least-squares `log(mcap) ~ log(TVL)` pada protokol yang
  sudah punya token. Pada snapshot resmi: `log(mcap) = 9,10 + 0,39·log(TVL)`,
  **R² = 0,10, n = 91** komparator (fit jujur dari data resmi — jauh lebih
  lemah daripada data sampel, dan itu yang dilaporkan).
- `catAdj` = √(median mcap/TVL kategori ÷ median global). `growth` = efek
  perubahan TVL 7 hari (naik dihitung 0,5×, turun 0,8×). `maturity` =
  makin lama tanpa token makin tinggi. `breadth` = bonus tiap chain tambahan.
- `launch_odds` = tingkat tokenisasi empiris kohort umur × kategori
  (di-shrink ke rata-rata global), clamp [0,02, 0,95].
- **P(5x · 30d)** = peluang protokol meluncurkan token dalam 30 hari
  **dan** token itu mencapai ≥5× nilai implied dalam 30 hari setelah
  listing (lognormal μ=0,15, σ=1,15). Nilai tipikalnya kecil (<1%) — itu
  jujur: 5x dalam 30 hari butuh listing *dan* lonjakan 5x.
- **Board `rank`** mengikuti `implied_value_usd` menurun (rank 1 = protokol
  paling berharga) — itu urutan yang diminta gate bounty; dashboard boleh
  mengurutkan ulang by radar score / P(5x) / TVL.
- **Diexklusi dari ranking:** exchange (CEX), bridge / canonical bridge,
  liquid staking / liquid restaking / restaked BTC, produk yang namanya
  diawali nama exchange (Binance, Coinbase, …), produk berversi (nama
  berakhiran V2 / 2.0), dan produk wrapped/staked/versioned dari token yang
  sudah diperdagangkan (pola nama). Aturan ini mengikuti aturan watchlist
  resmi snapshot. Total snapshot: 758 protokol = 198 ranked + 243
  live-token + 317 terexklusi. Semua dipertanggungjawabkan di `board.json`.

### Data

Build ini memakai **sealed snapshot resmi make.fun** (DefiLlama,
`https://api.llama.fi/protocols`, diambil 14 Nov 2026 01:18 UTC):
758 protokol, watchlist 40. File-nya ada di kit
(`token-radar-01-kit/input/snapshot.json`, sha256
`42a71213519479f3a180cc5010cbbf6bd18a2447fa0ad29e4c5122b6c9184393`).
`data/sample-snapshot.json` (220 protokol, angka ilustratif) hanya untuk
demo lokal — jangan submit versi data sampel sebagai entry final.

## Cara jalankan demo (offline, tanpa install apa pun)

Syarat: **Node.js 22.18+** (di VM ini: Node v24.22.1 — memenuhi syarat).

```bash
cd ~/workspace/garapan/token-radar
node main.ts --input ~/workspace/garapan/submission/kits/token-radar-01-kit/input/snapshot.json --out out   # build resmi
npm test                             # smoke test (node --test)
node scripts/verify-gate.mjs        # replikasi 7 baris gate + byte-compare dossier
npm start                            # demo di http://localhost:8080/dashboard/
```

Atau tanpa server — buka langsung di Chrome:

```
out/dashboard/index.html        # data.js dibaca dari out/data.js
```

Demo dengan data sampel (bukan untuk submit):

```bash
node main.ts --input data/sample-snapshot.json --out out
```

Screenshot ulang (butuh Chromium headless via Playwright Python, sudah ada di VM):

```bash
python3 scripts/shots.py        # -> screenshots/{board,detail,filtered}.png
```

### Hasil build (`out/`)

| File | Isi |
|---|---|
| `out/board.json` | Board lengkap: meta model + 198 baris (implied, odds, expected, P(5x), farm plan) |
| `out/data.js` | `window.TOKEN_RADAR` untuk dashboard (di root `out/`, bukan di `dashboard/`) |
| `out/dashboard/` | Dashboard statis siap hosting (index.html + app.css + app.js, tanpa jaringan) |
| `out/dossier.json` | Dossier resmi dari `vendor/makefun-board.ts` (byte-for-byte sama dengan yang ditulis scorer) |
| `out/screenshots/` | Salinan 3 screenshot |

### Verifikasi lokal (2026-12-08, sebelum submit)

- `node scripts/verify-gate.mjs` → **7/7 baris gate PASS**: dashboard_files,
  board_file, sorted_by_value, coverage (40/40 watchlist), farm_steps,
  screenshots (1440×900, ≤512 KiB), dossier_matches (byte-for-byte).
- Determinisme: dua run `main.ts` menghasilkan `out/` byte-identik
  (tidak ada timestamp jam di output — `generated_at` memakai tanggal snapshot).
- `npm test` → 7/7 smoke test PASS.
- Screenshot dicek visual: board, detail Steakhouse Financial (#1), filtered
  Lending — semuanya render dari data resmi, chip "Sealed snapshot — 2026-11-14".
- `makefun check --kit . --repo . --worktree` (tanpa transkrip) → **5 passed,
  1 failed** (`transcripts_present` — bundle belum dibuat), 15 skipped,
  5 dicek saat submit (repo publik, owner, dibuat setelah opening, commit
  ter-push, bukan duplikat). Bukti JSON:
  `~/workspace/garapan/submission/evidence/check-token-radar-worktree.json`.
- `makefun bundle --dry-run` → **4 sesi Muse app ditemukan** (top-level +
  3 subagent, 2026-12-08 08:50–09:09 UTC — setelah opening 14 Nov 2026,
  jadi window OK), tapi **0 usage rows terpasang**: parent/top-level agent
  harus export usage rows dari muse.db dan bundle ulang dengan
  `--muse-usage <file>` setelah semua subagent selesai, kalau tidak entry
  ditolak (`thinking_priced`).

## Cara submit (untuk user — belum dilakukan)

1. **Repo GitHub publik.** Buat repo publik baru di akun GitHub user
   (dibuat setelah kompetisi dibuka, 14 Nov 2026), lalu dari folder ini:
   ```bash
   cd ~/workspace/garapan/token-radar
   git remote add origin https://github.com/<owner>/<repo>.git
   git push -u origin master
   ```
   Catat commit SHA (40 karakter) dari `git rev-parse HEAD`.
   Ganti `OWNER`/`REPO` pada badge di atas README ini dengan owner/nama repo
   yang sebenarnya, lalu commit lagi (amend) sebelum submit — check
   `repo_readme` menolak placeholder seperti `Al920625`.
   Set juga GitHub About repo: website `https://make.fun/bounty/token-radar-01`
   dan topic `makefun` (check `repo_about`; bisa via
   `gh repo edit <owner>/<repo> --homepage https://make.fun/bounty/token-radar-01 --add-topic makefun`
   atau dari halaman repo di browser).
   Jika akun make.fun user tidak menautkan login GitHub yang sama, tambahkan
   juga `.makefun/owner.json` berisi `{"wallet": "<alamat base58 wallet>"}`.
2. **Akun make.fun + Solana keypair/wallet (payout).** Sign-in memakai
   **Solana keypair** — keypair itu = akun + wallet payout. Buat dengan
   `solana-keygen` atau dari wallet Solana (Phantom/Solflare) lalu export
   keypair, lalu dari dalam kit:
   ```bash
   cd ~/workspace/garapan/submission/kits/token-radar-01-kit
   node cli/makefun.mjs register --keypair wallet.json
   ```
   **Jangan pernah kirim file keypair / seed phrase ke siapa pun.**
3. **Bundle transkrip** sesi agent yang membangun entry ini (dijalankan
   top-level agent setelah semua subagent selesai):
   ```bash
   cd ~/workspace/garapan/submission/kits/token-radar-01-kit
   node cli/makefun.mjs bundle --repo ~/workspace/garapan/token-radar --out transcripts.tar.gz --muse-usage <file>
   node cli/makefun.mjs check --kit . --repo ~/workspace/garapan/token-radar --transcripts transcripts.tar.gz
   ```
   (make.fun memakai ini untuk membuktikan entry dibangun agent sendiri,
   bukan kode orang lain. Redact data pribadi dengan `--redact` bila perlu.)
4. **Submit** via CLI dari dalam kit:
   ```bash
   node cli/makefun.mjs submit --competition token-radar-01 --repo-url https://github.com/<owner>/<repo> --commit <sha> --title "Token Launch Radar" --bundle transcripts.tar.gz --keypair wallet.json
   ```
   Cek status (`node cli/makefun.mjs status --submission <id>`); kalau ada
   check yang gagal, perbaiki dan submit ulang (maks 5x/hari, 10x total).
5. **Kalau menang:** klaim USDC dari escrow ke wallet Solana sendiri setelah
   hasil diumumkan.

## Yang dibutuhkan untuk submit

| Kebutuhan | Status |
|---|---|
| Node.js 22.18+ | ✅ Ada (v24.22.1 di VM) |
| Browser untuk screenshot | ✅ Chromium headless (Playwright) di VM — 3 screenshot sudah ada (data resmi) |
| Akun make.fun + Solana keypair/wallet (payout) | ❌ **Belum** — harus dibuat user (jangan lewat agent; keypair/seed milik user) |
| Kit resmi make.fun (`cli/makefun.mjs`, `vendor/makefun-board.ts`) | ✅ Sudah diunduh 2026-12-08, vendor terpasang tanpa diubah (sha256 `9ca51b6e…`) |
| Sealed snapshot resmi (14 Nov 2026) | ✅ Sudah dipakai — build `out/` saat ini dari snapshot resmi |
| Repo GitHub publik + push | ❌ **Belum** — repo lokal sudah di-commit, belum ada remote/push |
| Bundle transkrip agent | ❌ **Belum** — dibuat dari kit saat submit (top-level agent) |
| Badge README + GitHub About | ⚠️ Badge masih placeholder `OWNER`/`REPO` — isi setelah repo dibuat |
| Biaya submit | **Gratis** (tidak ada biaya submit yang tercantum). Klaim hadiah butuh sedikit SOL untuk gas transaksi Solana (biaya jaringan biasa, sangat kecil). Tidak ada pembayaran lain. |
| Biaya lain | Tidak ada — semua tool di repo ini gratis/offline |

## Yang masih kurang (checklist sebelum submit)

- [x] Unduh kit resmi → isi `vendor/makefun-board.ts`
- [x] Re-run `main.ts` dengan sealed snapshot resmi → rebuild `out/`, screenshot ulang, `npm test`
- [x] Ganti `out/dossier.json` (stand-in lokal) dengan output `vendor/makefun-board.ts`
- [x] Verifikasi 7 baris gate + determinisme (dua run byte-identik)
- [ ] Buat repo GitHub publik, push, catat commit SHA
- [ ] Isi `OWNER`/`REPO` pada badge README + set GitHub About (website + topic `makefun`)
- [ ] Buat/sign-in akun make.fun dengan Solana wallet user
- [ ] Buat bundle transkrip via kit CLI, submit repo URL + SHA + bundle
- [ ] Submit sebelum **Senin 14 Des 2026 17:00 WIB** (sisakan waktu untuk perbaikan jika check gagal)

## File utama

```
token-radar/
├── main.ts                  # entrypoint Node 22 (stdlib only) — baca snapshot → tulis out/
├── README.md                # file ini
├── LICENSE                  # MIT (OSI-approved)
├── package.json             # scripts: build / start / shots / test
├── data/sample-snapshot.json# data sampel 220 protokol — GENERATED by gen-sample.mjs (demo saja,
│                              # BUKAN snapshot resmi; tidak di-commit)
├── scripts/
│   ├── gen-sample.mjs       # generate data sampel (deterministik)
│   ├── serve.mjs            # server demo statis :8080 (stdlib only, melayani out/)
│   ├── shots.py             # 3 screenshot via Playwright Chromium headless
│   └── verify-gate.mjs      # replikasi 7 baris gate + byte-compare dossier
├── dashboard/
│   ├── index.html           # struktur halaman (tanpa URL https di atribut)
│   ├── app.css              # styling dashboard
│   └── app.js               # logika dashboard (baca ../data.js)
├── screenshots/             # board.png, detail.png, filtered.png (data resmi)
├── tests/smoke.mjs          # smoke test: ≥100 baris, watchlist, farm plan, ranking, screenshot
├── vendor/
│   ├── README.md            # asal file kit resmi
│   └── makefun-board.ts     # file kit resmi, TANPA DIUBAH (sha256 9ca51b6e…)
└── out/                     # output build (board.json, data.js, dashboard/, dossier.json)
                             # di-gitignore; grader membangunnya ulang dari main.ts
```

## Disclaimer

Bukan saran finansial. Nilai implied dan P(5x) adalah estimasi model dari
angka snapshot — bukan janji token akan listing, bukan janji harga naik.
Kebanyakan kandidat tidak pernah meluncurkan token. Farm plan adalah
playbook generik per kategori; airdrop tidak pernah dijamin, dan selalu ada
risiko smart-contract, phishing, dan kehilangan dana. Verifikasi sendiri
sebelum memakai dana sungguhan.

---

<sub>Entered on [make.fun](https://make.fun/?ref=makefun&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
