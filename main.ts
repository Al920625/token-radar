#!/usr/bin/env node
/**
 * token-radar — main.ts
 * make.fun bounty "Build the best token launch radar" (token-radar-01).
 *
 * Reads a DefiLlama protocol snapshot (sealed snapshot, or the bundled sample),
 * scores every pre-token protocol, and writes:
 *   out/board.json      — the ranked board (all rankable pre-token protocols)
 *   out/data.js         — window.TOKEN_RADAR for the static dashboard
 *   out/dashboard/      — static dashboard (renders with no network)
 *   out/dossier.json    — official dossier from vendor/makefun-board.ts
 *                         (the kit's copy, unchanged)
 *   out/screenshots/    — copied from screenshots/ when present
 *
 * Node 22.18+ (type stripping), standard library only, deterministic.
 *
 * Usage:
 *   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
 *   node scripts/gen-sample.mjs && node main.ts --input data/sample-snapshot.json --out out
 *   (the sample is generated locally by gen-sample.mjs; it is not committed)
 *
 * Input: the sealed make.fun snapshot (official schema: tvl_usd, mcap_usd,
 * listed_at "YYYY-MM-DD", gecko_id, symbol, as_of, floor_usd, watchlist) or
 * the bundled sample snapshot (legacy schema). The official schema is
 * normalised to the internal shape below; the sample is demo-only.
 *
 * Output (deterministic: no wall-clock timestamps anywhere — the grader runs
 * the program twice and the two runs must write the same bytes):
 *   out/board.json      — {meta, rows}; rows ranked by implied_value_usd
 *                         descending (the gate's order), each with
 *                         implied_value_usd + farm_steps (gate shape) plus
 *                         the model's own expected_value / P(5x) fields
 *   out/data.js         — window.TOKEN_RADAR for the dashboard (root only)
 *   out/dashboard/      — static dashboard (index.html + app.css + app.js);
 *                         the page loads ../data.js, so data.js is NOT
 *                         inside dashboard/ (it would eat the dossier's
 *                         64 KiB text budget)
 *   out/dossier.json    — the official dossier from vendor/makefun-board.ts
 *   out/screenshots/    — copied from screenshots/ when present
 *
 * Model ("radar-6") — everything is fitted on the snapshot itself, nothing is
 * scored by name and nothing is hardcoded per protocol:
 *   1. Fit log(mcap) = a + b*log(TVL) by least squares on live-token protocols.
 *   2. implied = exp(a + b*log(TVL)) * catAdj * growth * maturity * breadth
 *      catAdj   = (median mcap/TVL of the protocol's category / global median)^0.5
 *      growth   = 1 + 0.5*chg7d (rises) or 1 + 0.8*chg7d (falls), chg clamped [-60%, +120%]
 *      maturity = 0.55 + 0.45*(1 - exp(-ageDays/730))   (pent-up time with no token)
 *      breadth  = 1 + 0.05*min(chains-1, 8)
 *   3. launch_odds = empirical cohort rate: P(token | age bucket) * category
 *      adjustment (shrunk toward the global rate), clamped [0.02, 0.95].
 *   4. expected_value = implied * launch_odds. Board rank follows implied
 *      value (the gate's order: rank 1 is the most valuable protocol); the
 *      dashboard's default sort is the radar score (expected value).
 *   5. P(5x in 30d) = P(launch within 30d) * P(token >= 5x implied within 30d
 *      of launch). P(launch in 30d) = 1-(1-launch_odds)^(30/365). The 5x leg is
 *      a lognormal with mu=0.15, sigma=1.15 (30d log-vol of a fresh token):
 *      P = 1 - Phi((ln5 - 0.15)/1.15) ~= 10.2%, adjusted by recent growth.
 *      This is the model's own estimate, never a promise — a token that has
 *      not launched cannot be "up 5x" yet, and most candidates never launch.
 */

import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-board.ts";

// ---------------------------------------------------------------- types
interface Proto {
  id?: string;
  name: string;
  slug: string;
  category: string;
  chains: string[];
  chain?: string;
  tvl: number;
  change_7d?: number | null;
  listedAt?: number | null;
  symbol?: string | null;
  gecko_id?: string | null;
  mcap?: number | null;
  url?: string;
  description?: string;
  parentProtocol?: string | null;
}

interface FarmStep {
  step: number;
  title: string;
  action: string;
  est_cost_usd: number;
  est_minutes: number;
  risk: string;
}

interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  primary_chain: string;
  url: string;
  tvl: number;
  tvl_change_7d: number | null;
  age_days: number;
  listed_at: string | null;
  watchlist: boolean;
  implied_value: number;
  implied_value_usd: number; // gate shape: same dollars as implied_value
  launch_odds: number;
  expected_value: number;
  p_5x_30d: number;
  radar_score: number;
  breakdown: {
    fit_value: number;
    category_adj: number;
    growth_factor: number;
    maturity_factor: number;
    breadth_factor: number;
    category_median_mcap_tvl: number | null;
    p_launch_30d: number;
    p_5x_given_launch: number;
  };
  comparables: { slug: string; name: string; tvl: number; mcap: number }[];
  farm_plan: FarmStep[];
  farm_steps: string[]; // gate shape: farm_plan as 6 strings, 20..600 chars each
}

// ---------------------------------------------------------------- small utils
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const median = (xs: number[]): number => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
// Standard normal CDF (Abramowitz & Stegun 7.1.26, |err| < 1.5e-7).
function normCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
const usd = (x: number): number => Math.round(x);
const fmtDate = (d: Date): string => d.toISOString().slice(0, 10);

function parseArgs(argv: string[]): { input: string; out: string } {
  let input = "data/sample-snapshot.json";
  let out = process.env.MAKEFUN_OUTPUT_DIR ?? "out";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--input" && argv[i + 1]) input = argv[++i];
    else if (argv[i] === "--out" && argv[i + 1]) out = argv[++i];
    else if (argv[i] === "--help" || argv[i] === "-h") {
      console.log("Usage: node main.ts --input <snapshot.json|directory> [--out <dir>]");
      process.exit(0);
    }
  }
  return { input, out };
}

interface SnapshotDoc {
  protocols: Proto[];
  snapshot_date: string | null;
  source: string | null;
  /** True when the input is the sealed make.fun snapshot (official schema). */
  sealed: boolean;
  /** The sealed snapshot's own watchlist slugs; [] for the sample. */
  watchlist: string[];
  floor_usd: number | null;
}

/**
 * Read a snapshot in either schema and normalise it to the internal shape:
 * - official (sealed, /input/snapshot.json): as_of, source, floor_usd,
 *   protocols with slug/name/category/chains/tvl_usd/change_7d/mcap_usd/
 *   listed_at ("YYYY-MM-DD")/gecko_id/symbol, plus watchlist slugs.
 * - sample (data/sample-snapshot.json, demo only): snapshot_date plus
 *   protocols with tvl/mcap/listedAt (unix seconds)/symbol/parentProtocol.
 */
function loadSnapshot(inputPath: string): SnapshotDoc {
  let file = resolve(inputPath);
  if (existsSync(file) && statSync(file).isDirectory()) {
    const cand = join(file, "snapshot.json");
    if (!existsSync(cand)) throw new Error(`directory ${inputPath} has no snapshot.json`);
    file = cand;
  }
  const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
  const obj = Array.isArray(raw) ? {} : (raw as Record<string, unknown>);
  const arr = Array.isArray(raw) ? raw : (obj as { protocols?: unknown }).protocols;
  if (!Array.isArray(arr)) throw new Error(`snapshot ${inputPath} has no protocols array`);
  const first = arr[0] as Record<string, unknown> | undefined;
  const sealed = !Array.isArray(raw) && typeof obj.as_of === "string" && first != null && typeof first.tvl_usd === "number";
  const protocols: Proto[] = (arr as Record<string, unknown>[]).map((p) => {
    if (sealed) {
      return {
        name: String(p.name),
        slug: String(p.slug),
        category: typeof p.category === "string" ? p.category : "Unknown",
        chains: Array.isArray(p.chains) ? (p.chains as unknown[]).filter((c): c is string => typeof c === "string") : [],
        tvl: typeof p.tvl_usd === "number" ? p.tvl_usd : 0,
        change_7d: typeof p.change_7d === "number" ? p.change_7d : null,
        listedAt: typeof p.listed_at === "string" ? Math.floor(Date.parse(`${p.listed_at}T00:00:00Z`) / 1000) : null,
        symbol: typeof p.symbol === "string" ? p.symbol : null,
        gecko_id: typeof p.gecko_id === "string" ? p.gecko_id : null,
        mcap: typeof p.mcap_usd === "number" ? p.mcap_usd : null,
        url: `https://defillama.com/protocol/${String(p.slug)}`,
      };
    }
    return {
      ...(p as unknown as Proto),
      category: typeof p.category === "string" ? p.category : "Unknown",
      chains: Array.isArray(p.chains) ? (p.chains as unknown[]).filter((c): c is string => typeof c === "string") : [],
      gecko_id: null,
      url: typeof p.url === "string" ? p.url : `https://defillama.com/protocol/${String(p.slug)}`,
    };
  });
  return {
    protocols,
    snapshot_date: sealed ? (obj.as_of as string) : typeof obj.snapshot_date === "string" ? obj.snapshot_date : null,
    source: typeof obj.source === "string" ? obj.source : null,
    sealed,
    watchlist: sealed && Array.isArray(obj.watchlist) ? (obj.watchlist as unknown[]).filter((s): s is string => typeof s === "string") : [],
    floor_usd: sealed && typeof obj.floor_usd === "number" ? obj.floor_usd : null,
  };
}

// ---------------------------------------------------------------- classification
// Exclusion follows the sealed snapshot's own watchlist rule (input/README.md):
// a bridged, wrapped or staked product of a token that already trades is not
// a protocol still waiting on a launch of its own — WBTC is Bitcoin on
// Ethereum, Binance staked ETH is ETH in Binance's staking product. The
// snapshot carries no parentProtocol field, so the rule is applied from the
// fields it does carry: category, name pattern and name prefix.
const EXCLUDED_CATEGORIES = new Set(["CEX", "Centralized Exchange", "Bridge", "Canonical Bridge", "Liquid Staking", "Liquid Restaking", "Restaked BTC"]);
const EXCHANGE_PREFIXES = ["Binance", "Coinbase", "Bybit", "Kraken", "Bitget", "OKX", "Bitfinex", "Gemini"];
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const WRAPPED_RE = /(wrapped|wsteth|weeth|ezeth|cbeth|reth|susde|jitosol|sdai|staked-?(eth|btc|sol)|bridged)/i;

function isExcluded(p: Proto): string | null {
  if (EXCLUDED_CATEGORIES.has(p.category)) return `category ${p.category} is a bridged/wrapped/staked product, not a launch candidate`;
  if (p.parentProtocol) return "versioned/wrapped product of a protocol that trades";
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return "named for an exchange whose token already trades";
  if (VERSIONED_NAME.test(p.name)) return "versioned product of a protocol that trades";
  if (WRAPPED_WORD.test(p.name) || WRAPPED_RE.test(p.slug) || WRAPPED_RE.test(p.name)) return "wrapped/staked product of a token that trades";
  return null;
}
/** A protocol records a token when any of the token fields is set (the sealed snapshot's isPreToken is the negation: mcap, gecko_id and symbol all null). */
const hasToken = (p: Proto): boolean => (p.symbol != null && p.symbol !== "") || p.gecko_id != null || p.mcap != null;
const ageDays = (p: Proto, asOf: Date): number | null =>
  p.listedAt ? Math.max(0, Math.floor((asOf.getTime() / 1000 - p.listedAt) / 86400)) : null;

// ---------------------------------------------------------------- farm plans
const GAS_USD: Record<string, number> = {
  Ethereum: 18, Bitcoin: 3, Solana: 0.4, Base: 0.25, Arbitrum: 0.8, Optimism: 0.6,
  Polygon: 0.15, "BNB Chain": 0.5, Avalanche: 0.8, Starknet: 0.5, Blast: 0.4,
  Berachain: 0.5, "Hyperliquid L1": 0.3, Plume: 0.3, Linea: 0.3, Metis: 0.3,
  Monad: 0.3, "dYdX Chain": 0.3, Fraxtal: 0.3, Axelar: 0.3, Cosmos: 0.3, Tron: 1,
};
const gasFor = (chain: string): number => GAS_USD[chain] ?? 1.5;

interface CatPlay { use: string; repeat: string; hold: string }
const CAT_PLAY: Record<string, CatPlay> = {
  "Lending": { use: "Supply $100–$500 of collateral on {name} on {chain}", repeat: "Borrow ≤30% LTV against it and repay within 7 days; do this twice", hold: "Leave collateral supplied for 30+ days without withdrawing" },
  "DEX": { use: "Swap $100–$500 through {name} on {chain} across 2–3 pairs", repeat: "Provide liquidity to one pool and keep the position for at least 14 days", hold: "Keep the LP position through a full fee epoch" },
  "DEX Aggregator": { use: "Route $100–$500 of swaps through {name} on {chain}", repeat: "Swap weekly for 4 weeks, varying pairs and sizes", hold: "Use {name} as your default router for a month" },
  "Liquid Staking": { use: "Stake $100–$500 via {name} on {chain} and hold the receipt token", repeat: "Top up the stake once and use the receipt token in one DeFi position", hold: "Hold the staked position for 30+ days" },
  "Liquid Restaking": { use: "Restake $100–$500 via {name} on {chain} and hold the receipt token", repeat: "Deposit into one of {name}'s vaults or partner integrations", hold: "Hold the restaked position for 30+ days" },
  "Restaking": { use: "Deposit $100–$500 into {name} on {chain} and delegate to an operator", repeat: "Try a second AVS / vault allocation after the first week", hold: "Keep the deposit active for 30+ days" },
  "Yield": { use: "Deposit $100–$500 into {name}'s highest-TVL vault on {chain}", repeat: "Claim rewards weekly and re-deposit them for 4 weeks", hold: "Stay deposited through one full reward epoch" },
  "Yield Aggregator": { use: "Deposit $100–$500 into a {name} vault on {chain}", repeat: "Rebalance between two of {name}'s vaults once", hold: "Stay deposited for 30+ days" },
  "Derivatives": { use: "Open a small ($50–$200, ≤2x) position on {name} on {chain} and close it", repeat: "Trade once a week for 4 weeks, keeping sizes small", hold: "Keep an account funded and active for a month" },
  "CDP": { use: "Lock $100–$500 of collateral on {name} on {chain} and mint a small amount", repeat: "Adjust the position once (add collateral or repay) within two weeks", hold: "Keep the vault open and healthy (≥200% collateral) for 30+ days" },
  "RWA": { use: "Buy $100–$500 of {name}'s tokenised asset on {chain}", repeat: "Hold through one distribution / coupon cycle", hold: "Hold the position for 30+ days and complete KYC if required" },
  "Bridge": { use: "Bridge $100–$500 through {name} to {chain}", repeat: "Bridge again in the opposite direction after a week", hold: "Use {name} for 3+ transfers over a month" },
  "Prediction Market": { use: "Place $20–$100 of predictions on {name} across 2–3 markets", repeat: "Trade weekly for 4 weeks; add and remove liquidity if offered", hold: "Keep an active account with open positions for a month" },
  "NFT Marketplace": { use: "Buy or list one NFT on {name} (total exposure $50–$200)", repeat: "Trade once a week for 4 weeks", hold: "Keep the account active for a month" },
  "Risk Curator": { use: "Deposit $100–$500 into a vault curated by {name} on {chain}", repeat: "Compare two curators' vaults and allocate to a second one", hold: "Stay deposited for 30+ days" },
  "Insurance": { use: "Buy $100–$500 of cover on {name} for a protocol you use", repeat: "Renew or extend the cover once before expiry", hold: "Hold active cover for 30+ days" },
  "Payments": { use: "Pay or receive $50–$200 through {name} on {chain}", repeat: "Use {name} for a second payment the following week", hold: "Use {name} as a payment rail for a month" },
  "Privacy": { use: "Use {name} on {chain} for one shielded transfer ($50–$200)", repeat: "Repeat the shielded flow once a week for 3 weeks", hold: "Keep the shielded balance active for a month" },
  "Social": { use: "Create and fund an account on {name} and post / interact daily for a week", repeat: "Engage weekly for 4 weeks", hold: "Stay active on {name} for a month" },
  "Launchpad": { use: "Participate in one launch on {name} with $50–$200", repeat: "Join a second launch or stake for allocation the next week", hold: "Hold the allocation for 30+ days" },
};
const DEFAULT_PLAY: CatPlay = {
  use: "Use {name}'s core product on {chain} with $100–$500",
  repeat: "Repeat the core action weekly for 4 weeks",
  hold: "Keep an active position on {name} for 30+ days",
};
const fill = (s: string, name: string, chain: string): string => s.replaceAll("{name}", name).replaceAll("{chain}", chain);

function farmPlan(p: Proto): FarmStep[] {
  const play = CAT_PLAY[p.category] ?? DEFAULT_PLAY;
  const chain = p.chains[0] ?? "Ethereum";
  const gas = gasFor(chain);
  const name = p.name;
  return [
    { step: 1, title: "Set up", action: `Create or refresh a wallet on ${chain}, fund it with gas plus your position size, and bookmark ${name}'s official app (${p.url ?? `https://defillama.com/protocol/${p.slug}`}). Verify the URL — never click links from DMs.`, est_cost_usd: gas, est_minutes: 15, risk: "Phishing links are the most common loss vector; only use the official app URL." },
    { step: 2, title: "Use the product", action: fill(play.use, name, chain) + ".", est_cost_usd: gas * 2 + 1, est_minutes: 30, risk: "Smart-contract risk: only deposit money you can afford to lose." },
    { step: 3, title: "Repeat", action: fill(play.repeat, name, chain) + ".", est_cost_usd: gas * 3 + 1, est_minutes: 60, risk: "Each repeat costs gas; on Ethereum, batch actions when gas is low." },
    { step: 4, title: "Hold", action: fill(play.hold, name, chain) + ".", est_cost_usd: 0, est_minutes: 10, risk: "Impermanent loss / depeg risk applies while the position is open." },
    { step: 5, title: "Points & quests", action: `Check ${name}'s points, quest or leaderboard page weekly and complete any listed on-chain tasks. Skip any task that asks for a seed phrase or an unlimited approval.`, est_cost_usd: gas, est_minutes: 20, risk: "Airdrop criteria are never announced in advance; points do not guarantee a token." },
    { step: 6, title: "Monitor", action: `Follow ${name}'s official announcements and set a weekly reminder. Eligibility snapshots usually close with no warning, and claiming windows expire.`, est_cost_usd: 0, est_minutes: 10, risk: "Unclaimed allocations expire; fake 'claim' sites appear within minutes of a real launch." },
  ];
}

// ---------------------------------------------------------------- main
/** The gate's farm_steps: the 6-step plan as plain strings (20..600 chars each). */
function farmStepStrings(plan: FarmStep[]): string[] {
  return plan.map((s) => {
    let t = `${s.title}. ${s.action} Cost: ~$${s.est_cost_usd}. Time: ${s.est_minutes} min. Risk: ${s.risk}`;
    if (t.length > 600) t = `${t.slice(0, 597)}...`;
    return t;
  });
}

function main(): void {
  const { input, out } = parseArgs(process.argv.slice(2));
  const root = dirname(fileURLToPath(import.meta.url));
  const { protocols, snapshot_date, source, sealed, watchlist, floor_usd } = loadSnapshot(input);
  const watchlistSet = new Set(watchlist);
  const isWatchlist = (p: Proto): boolean => (sealed ? watchlistSet.has(p.slug) : p.tvl >= 50_000_000);
  const asOf = snapshot_date ? new Date(snapshot_date + "T00:00:00Z") : new Date();
  if (Number.isNaN(asOf.getTime())) throw new Error(`bad snapshot_date ${snapshot_date}`);

  // --- classify
  const excluded: { slug: string; name: string; category: string; reason: string }[] = [];
  const live: Proto[] = [];
  const pre: Proto[] = [];
  for (const p of protocols) {
    const reason = isExcluded(p);
    if (reason) { excluded.push({ slug: p.slug, name: p.name, category: p.category, reason }); continue; }
    if (hasToken(p)) live.push(p);
    else if (p.tvl > 0) pre.push(p);
  }

  // --- fit log(mcap) = a + b*log(TVL) on live-token comps
  const comps = live.filter((p) => p.tvl > 0 && (p.mcap ?? 0) > 0);
  const xs = comps.map((p) => Math.log(p.tvl));
  const ys = comps.map((p) => Math.log(p.mcap as number));
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, sst = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; sst += (ys[i] - my) ** 2; }
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i] - (intercept + slope * xs[i])) ** 2;
  const r2 = 1 - sse / sst;
  const ratios = comps.map((p) => (p.mcap as number) / p.tvl);
  const globalMedian = median(ratios);

  // --- category medians (mcap/TVL) among live comps
  const byCat = new Map<string, number[]>();
  for (const p of comps) {
    const arr = byCat.get(p.category) ?? [];
    arr.push((p.mcap as number) / p.tvl);
    byCat.set(p.category, arr);
  }
  const catMedian = new Map<string, number>();
  for (const [c, arr] of byCat) catMedian.set(c, median(arr));

  // --- cohort launch odds: token rate by age bucket, category-adjusted
  const buckets: [number, number][] = [[0, 180], [180, 365], [365, 730], [730, 1100], [1100, Infinity]];
  const bucketLabel = (d: number | null): number => {
    if (d == null) return -1;
    for (let i = 0; i < buckets.length; i++) if (d >= buckets[i][0] && d < buckets[i][1]) return i;
    return buckets.length - 1;
  };
  const dated = protocols.filter((p) => !isExcluded(p) && ageDays(p, asOf) != null);
  const bucketRate: number[] = buckets.map((_, i) => {
    const inB = dated.filter((p) => bucketLabel(ageDays(p, asOf)) === i);
    return inB.length ? inB.filter(hasToken).length / inB.length : NaN;
  });
  const globalRate = dated.length ? dated.filter(hasToken).length / dated.length : 0.5;
  // Fill empty buckets with the global rate.
  for (let i = 0; i < bucketRate.length; i++) if (Number.isNaN(bucketRate[i])) bucketRate[i] = globalRate;
  const catTotals = new Map<string, { t: number; k: number }>();
  for (const p of dated) {
    const e = catTotals.get(p.category) ?? { t: 0, k: 0 };
    e.t++; if (hasToken(p)) e.k++;
    catTotals.set(p.category, e);
  }
  const catRate = (cat: string): number => {
    const e = catTotals.get(cat);
    if (!e) return globalRate;
    return (e.k + 5 * globalRate) / (e.t + 5); // shrunk toward global
  };

  // --- score the board
  const P5X_MU = 0.15, P5X_SIGMA = 1.15;
  const p5xGiven = 1 - normCdf((Math.log(5) - P5X_MU) / P5X_SIGMA);
  const rows: BoardRow[] = pre.map((p) => {
    const age = ageDays(p, asOf) ?? 0;
    const fitValue = Math.exp(intercept + slope * Math.log(p.tvl));
    const catMed = catMedian.get(p.category) ?? null;
    const catAdj = clamp(Math.sqrt((catMed ?? globalMedian) / globalMedian), 0.5, 2);
    const chg = p.change_7d ?? 0;
    const growth = chg >= 0 ? 1 + 0.5 * Math.min(chg, 120) / 100 : 1 + 0.8 * Math.max(chg, -60) / 100;
    const maturity = 0.55 + 0.45 * (1 - Math.exp(-age / 730));
    const breadth = 1 + 0.05 * Math.min(Math.max(p.chains.length - 1, 0), 8);
    const implied = fitValue * catAdj * growth * maturity * breadth;
    const bIdx = bucketLabel(age);
    const odds = clamp(bucketRate[bIdx] * Math.sqrt(catRate(p.category) / globalRate), 0.02, 0.95);
    const expected = implied * odds;
    const pLaunch30 = 1 - Math.pow(1 - odds, 30 / 365);
    const p5x = pLaunch30 * p5xGiven * clamp(1 + chg / 200, 0.8, 1.3);
    const compPool = comps.filter((c) => c.category === p.category);
    const pool = compPool.length >= 2 ? compPool : comps;
    const comparables = [...pool]
      .sort((a, b) => Math.abs(Math.log(a.tvl / p.tvl)) - Math.abs(Math.log(b.tvl / p.tvl)))
      .slice(0, 3)
      .map((c) => ({ slug: c.slug, name: c.name, tvl: c.tvl, mcap: c.mcap as number }));
    const plan = farmPlan(p);
    return {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      primary_chain: p.chains[0] ?? "Ethereum",
      url: p.url ?? `https://defillama.com/protocol/${p.slug}`,
      tvl: p.tvl,
      tvl_change_7d: p.change_7d ?? null,
      age_days: age,
      listed_at: p.listedAt ? fmtDate(new Date(p.listedAt * 1000)) : null,
      watchlist: isWatchlist(p),
      implied_value: usd(implied),
      implied_value_usd: usd(implied),
      launch_odds: +odds.toFixed(4),
      expected_value: usd(expected),
      p_5x_30d: +p5x.toFixed(5),
      radar_score: usd(expected),
      breakdown: {
        fit_value: usd(fitValue),
        category_adj: +catAdj.toFixed(3),
        growth_factor: +growth.toFixed(3),
        maturity_factor: +maturity.toFixed(3),
        breadth_factor: +breadth.toFixed(3),
        category_median_mcap_tvl: catMed == null ? null : +catMed.toFixed(4),
        p_launch_30d: +pLaunch30.toFixed(5),
        p_5x_given_launch: +p5xGiven.toFixed(4),
      },
      comparables,
      farm_plan: plan,
      farm_steps: farmStepStrings(plan),
    };
  });
  // The gate's order: rank 1 is the board's most valuable protocol — ranks
  // follow implied_value_usd descending (the dashboard may sort by radar
  // score / P(5x) / TVL on its own; rank is the model's claim, not the
  // page's order).
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.expected_value - a.expected_value || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => { r.rank = i + 1; });

  // Gate self-check (mirrors the starter's boardIssue): refuse to write a
  // board the sealed scorer would refuse.
  const gateIssue = ((): string | null => {
    if (rows.length < 100) return `only ${rows.length} rows (the gate needs at least 100)`;
    const slugs = new Set(rows.map((r) => r.slug));
    const missing = watchlist.filter((s) => !slugs.has(s));
    if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? "" : "s"}: ${missing.slice(0, 5).join(", ")}`;
    for (let i = 1; i < rows.length; i++) if (rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
    if (rows[0]!.implied_value_usd === rows[rows.length - 1]!.implied_value_usd) return `all ${rows.length} rows share the same implied value`;
    for (const r of rows) {
      if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
      for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
      if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    return null;
  })();
  if (gateIssue !== null) {
    console.error(`token-radar: the model wrote a board the gate refuses: ${gateIssue}`);
    process.exit(1);
  }

  const watchlistRows = rows.filter((r) => r.watchlist);
  const meta = {
    bounty: "token-radar-01",
    title: "Build the best token launch radar",
    // Deterministic: the snapshot's own date, never the wall clock — the
    // grader runs this program twice and the outputs must be byte-identical.
    generated_at: snapshot_date ?? fmtDate(asOf),
    snapshot: { date: snapshot_date ?? fmtDate(asOf), source, protocols: protocols.length, sealed, floor_usd },
    model: {
      name: "radar-6",
      fit: { intercept: +intercept.toFixed(4), slope: +slope.toFixed(4), r2: +r2.toFixed(4), n_comps: n, global_median_mcap_tvl: +globalMedian.toFixed(4) },
      formula: "implied = exp(a + b*ln(TVL)) * catAdj * growth * maturity * breadth; expected = implied * launch_odds; P(5x,30d) = (1-(1-launch_odds)^(30/365)) * (1-Phi((ln5-0.15)/1.15)) * growthAdj",
      launch_odds_buckets: buckets.map(([lo, hi], i) => ({ age_days: `${lo}–${hi === Infinity ? "∞" : hi}`, token_rate: +bucketRate[i].toFixed(3) })),
      p_5x_given_launch: +p5xGiven.toFixed(4),
      note: "Implied values and P(5x) are this entry's own model estimates from the snapshot's own figures — not a prediction that a token will launch, and not financial advice.",
    },
    coverage: {
      protocols_in_snapshot: protocols.length,
      ranked_pre_token: rows.length,
      watchlist_total: sealed ? watchlist.length : watchlistRows.length,
      watchlist_covered: watchlistRows.length,
      live_token: live.length,
      excluded: excluded.length,
    },
    totals: {
      ranked_tvl_usd: rows.reduce((a, r) => a + r.tvl, 0),
      implied_value_usd: rows.reduce((a, r) => a + r.implied_value, 0),
      expected_value_usd: rows.reduce((a, r) => a + r.expected_value, 0),
    },
  };

  const board = { meta, rows };
  const liveToken = [...live]
    .filter((p) => (p.mcap ?? 0) > 0)
    .sort((a, b) => (b.mcap as number) - (a.mcap as number))
    .slice(0, 30)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl: p.tvl, mcap: p.mcap as number, symbol: p.symbol }));
  const data = {
    meta,
    rows,
    live_token: liveToken,
    excluded,
    charts: {
      scatter: comps.map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl: p.tvl, mcap: p.mcap as number })),
      fit_line: (() => {
        const tvls = comps.map((p) => p.tvl);
        const lo = Math.min(...tvls), hi = Math.max(...tvls);
        return [{ tvl: lo, mcap: Math.exp(intercept + slope * Math.log(lo)) }, { tvl: hi, mcap: Math.exp(intercept + slope * Math.log(hi)) }];
      })(),
      category_multiples: [...catMedian.entries()]
        .map(([category, multiple]) => ({ category, multiple: +multiple.toFixed(4), n: (byCat.get(category) ?? []).length }))
        .sort((a, b) => b.multiple - a.multiple),
      age_buckets: buckets.map(([lo, hi], i) => ({ bucket: `${lo}–${hi === Infinity ? "∞" : hi}d`, token_rate: +bucketRate[i].toFixed(3) })),
    },
  };

  // --- write outputs (dossier last: the scorer rebuilds it from this /output
  // and compares bytes, so it must be built from the finished directory)
  const outDir = resolve(out);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "board.json"), JSON.stringify(board, null, 2) + "\n");
  const dataJs = `// Generated by main.ts — snapshot ${meta.generated_at}. Do not edit by hand.\nwindow.TOKEN_RADAR = ${JSON.stringify(data)};\n`;
  writeFileSync(join(outDir, "data.js"), dataJs);

  // dashboard/ -> out/dashboard/ (index.html + app.css + app.js; the page
  // loads ../data.js, so no data.js goes inside dashboard/)
  const dashSrc = join(root, "dashboard");
  const dashOut = join(outDir, "dashboard");
  if (existsSync(dashSrc)) {
    mkdirSync(dashOut, { recursive: true });
    cpSync(dashSrc, dashOut, { recursive: true });
  }

  // screenshots/ -> out/screenshots/
  const shotsSrc = join(root, "screenshots");
  const shotsOut = join(outDir, "screenshots");
  if (existsSync(shotsSrc) && readdirSync(shotsSrc).length > 0) {
    mkdirSync(shotsOut, { recursive: true });
    for (const f of readdirSync(shotsSrc)) copyFileSync(join(shotsSrc, f), join(shotsOut, f));
  }

  // The official dossier: byte for byte what the scorer rebuilds with
  // buildDossier('/output', {text_max_bytes: 65536}). The other caps only
  // refuse (screenshots 3-4 at most 512 KiB; dashboard at most 400 files
  // and 4 MiB); passing them makes this program fail where the scorer would.
  writeFileSync(
    join(outDir, "dossier.json"),
    buildDossier(outDir, {
      text_max_bytes: 65_536,
      screenshots: { max: 4, max_bytes: 524_288 },
      dashboard: { max_files: 400, max_bytes: 4_194_304 },
    }),
  );

  console.log(`token-radar (radar-6) — ${rows.length} ranked, ${watchlistRows.length} watchlist, ${live.length} live-token, ${excluded.length} excluded`);
  console.log(`fit: log(mcap) = ${intercept.toFixed(2)} + ${slope.toFixed(2)}*log(TVL), R²=${r2.toFixed(2)}, n=${n}`);
  console.log(`#1 ${rows[0].name}: implied $${(rows[0].implied_value / 1e6).toFixed(0)}M, expected $${(rows[0].expected_value / 1e6).toFixed(0)}M, P(5x,30d)=${(rows[0].p_5x_30d * 100).toFixed(2)}%`);
  console.log(`wrote ${join(outDir, "board.json")}, ${join(outDir, "data.js")}, ${join(outDir, "dashboard/")}, ${join(outDir, "dossier.json")}`);
  console.log(`input: ${basename(input)} (${protocols.length} protocols, as of ${meta.snapshot.date})`);
}

main();
