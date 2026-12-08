// Independent re-check of the token-radar gate rows (from competition.yaml),
// plus dossier byte-equality exactly as the gate computes it.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { buildDossier } from "../vendor/makefun-board.ts";

import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const fails = [];
const ok = (name, cond, detail = "") => console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`) || (cond || fails.push(name));

// 1. dashboard_files
const dash = readdirSync(join(OUT, "dashboard"));
const dashOk = dash.includes("index.html") && dash.some(f => f.endsWith(".css")) && dash.some(f => f.endsWith(".js"));
let dashBytes = 0, dashBad = null;
const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
for (const f of dash) {
  const st = statSync(join(OUT, "dashboard", f));
  dashBytes += st.size;
  if (!NAME.test(f)) dashBad = f;
  const txt = readFileSync(join(OUT, "dashboard", f), "utf8");
  if (f.endsWith(".html") && /<[^>]+\s(?:href|src)\s*=\s*["']https?:\/\//i.test(txt)) dashBad = f + " (http attr)";
  if (f.endsWith(".css") && /https?:\/\//.test(txt)) dashBad = f + " (http in css)";
  if (f.endsWith(".js") && /^\s*import\s+.*from\s*["']https?:\/\//m.test(txt)) dashBad = f + " (http import)";
}
ok("dashboard_files", dashOk && dash.length <= 400 && dashBytes <= 4*1024*1024 && !dashBad, `${dash.length} files, ${dashBytes} bytes`);

// 2-5. board.json
const snap = JSON.parse(readFileSync("/home/hatch/workspace/garapan/submission/kits/token-radar-01-kit/input/snapshot.json", "utf8"));
const board = JSON.parse(readFileSync(join(OUT, "board.json"), "utf8"));
const rows = board.rows;
const slugs = new Set(snap.protocols.map(p => p.slug));
ok("board_file: 100-4000 rows, <=8MiB", rows.length >= 100 && rows.length <= 4000 && statSync(join(OUT,"board.json")).size <= 8*1024*1024, `${rows.length} rows`);
let boardBad = null;
const seen = new Set();
for (const r of rows) {
  if (!slugs.has(r.slug) || seen.has(r.slug) || typeof r.name !== "string" || !r.name) { boardBad = r.slug; break; }
  seen.add(r.slug);
  if (!Number.isSafeInteger(r.rank) || r.rank <= 0) { boardBad = r.slug + " rank"; break; }
  if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) { boardBad = r.slug + " implied"; break; }
  if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) { boardBad = r.slug + " farm_steps count"; break; }
  for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) { boardBad = r.slug + " farm_step len " + s.trim().length; break; }
  if (boardBad) break;
}
ok("board_file: row shapes", !boardBad, boardBad ?? "all rows ok");
const ranks = rows.map(r => r.rank).sort((a,b)=>a-b);
ok("sorted_by_value: ranks 1..N, implied non-increasing", ranks.every((v,i)=>v===i+1) && rows.every((r,i)=> i===0 || rows[i-1].implied_value_usd >= r.implied_value_usd) && rows[0].implied_value_usd !== rows[rows.length-1].implied_value_usd);
const missing = snap.watchlist.filter(s => !seen.has(s));
ok("coverage: whole watchlist", missing.length === 0, missing.length ? "missing: "+missing.join(",") : "40/40");

// 6. screenshots
const shots = readdirSync(join(OUT, "screenshots")).filter(f => !f.startsWith("."));
let shotsOk = shots.length >= 3 && shots.length <= 4;
for (const f of shots) {
  const b = readFileSync(join(OUT, "screenshots", f));
  if (b.length > 524288) shotsOk = false;
  const isPng = b[0]===0x89 && b[1]===0x50;
  if (!isPng && !(b[0]===0xff && b[1]===0xd8)) shotsOk = false;
}
ok("screenshots: 3-4, <=512KiB, PNG/JPEG", shotsOk, shots.map(f=>`${f} ${statSync(join(OUT,"screenshots",f)).size}B`).join(", "));

// 7. dossier_matches — exactly as the gate calls it: only text_max_bytes
const gateDossier = buildDossier(OUT, { text_max_bytes: 65536 });
const mine = readFileSync(join(OUT, "dossier.json"));
ok("dossier_matches: byte-for-byte vs gate call", Buffer.compare(Buffer.from(gateDossier), mine) === 0, `gate ${gateDossier.length}B vs mine ${mine.length}B, dossier ${mine.length <= 1572864 ? "<=1.5MiB" : "OVER 1.5MiB"}`);

const d = JSON.parse(mine.toString());
console.log("dossier text bytes:", Buffer.byteLength(d.text, "utf8"), "| images:", d.images.map(i=>i.name).join(", "));
console.log(fails.length ? `\n${fails.length} FAILURES: ${fails.join(", ")}` : "\nALL GATE ROWS PASS (local replication)");
process.exit(fails.length ? 1 : 0);
