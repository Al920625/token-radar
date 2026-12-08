# vendor/ — file dari kit resmi make.fun

`vendor/makefun-board.ts` adalah file resmi dari kit make.fun
(`token-radar-01-kit/starter/vendor/makefun-board.ts`), disalin **tanpa
diubah** pada 2026-12-08. sha256-nya:

```
9ca51b6e5cd84fe46cb0efa61e2ea99365a1fb0e21f2b75e6007f977f0dc326e
```

sama dengan yang tercatat di `kit.json` kit. File ini menghasilkan
`dossier.json` resmi: `main.ts` memanggil
`buildDossier(out, { text_max_bytes: 65536, screenshots: { max: 4,
max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } })`
dan menulis hasilnya ke `out/dossier.json`. Scorer membangun ulang dossier
yang sama dari `out/` dan membandingkan byte-for-byte — verifikasi lokal ada
di `scripts/verify-gate.mjs`.

Jangan edit file ini. Kalau kit diperbarui, unduh kit baru dari halaman
bounty https://make.fun/bounty/token-radar-01 dan salin ulang file-nya.
