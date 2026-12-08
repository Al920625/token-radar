// serve.mjs — zero-dependency static server for the local demo.
// Serves out/ on http://localhost:8080 (open /dashboard/; falls back to
// the repo root when nothing is built yet).
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(join(fileURLToPath(import.meta.url), "..", ".."));
// Serve out/ (dashboard/index.html loads ../data.js from the same tree);
// fall back to the repo root when nothing is built yet.
const dir = existsSync(join(root, "out", "dashboard", "index.html")) ? join(root, "out") : root;
const PORT = Number(process.env.PORT ?? 8080);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".css": "text/css", ".svg": "image/svg+xml" };

createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  let path = normalize(join(dir, url === "/" ? "index.html" : url));
  if (!path.startsWith(dir)) { res.writeHead(403); res.end("forbidden"); return; }
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "index.html");
  if (!existsSync(path)) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": MIME[extname(path)] ?? "application/octet-stream" });
  res.end(readFileSync(path));
}).listen(PORT, () => {
  console.log(`Token Launch Radar demo: http://localhost:${PORT}/dashboard/`);
  console.log(`Serving: ${dir}`);
  console.log("Open it in Chrome, then take the 3 screenshots (board, detail, filtered) if you need them.");
});
