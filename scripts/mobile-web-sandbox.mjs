#!/usr/bin/env node
// Open a mobile app (mobile-office / mobile-pos) in Chrome on a COPY of the
// database, cut off from the real server — for checking UI and data on a PC.
//
//   node scripts/mobile-web-sandbox.mjs office            → http://localhost:8081
//   node scripts/mobile-web-sandbox.mjs pos               → http://localhost:8082
//   node scripts/mobile-web-sandbox.mjs office --fresh    (re-take the copy first)
//
// The copy is the same one the desktop sandbox uses
// (<Desktop>\baraka\baraka-sandbox\baraka-sandbox.db, taken read-only from
// the desktop's live database by client/scripts/sandbox.mjs). The app loads
// it into browser memory: edits never touch the file, and a page reload
// starts again from the clean copy.
//
// Why a proxy: expo-sqlite on the web needs a cross-origin-isolated page
// (COOP/COEP headers), but Expo CLI serves the HTML page itself, ahead of
// Metro's middleware — so the headers are added here, in front of it.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SANDBOX_DB = resolve(root, '..', 'baraka-sandbox', 'baraka-sandbox.db')
const [which = 'office', ...flags] = process.argv.slice(2)
const apps = {
  office: { dir: 'mobile-office', port: 8081, expoPort: 19081 },
  pos: { dir: 'mobile-pos', port: 8082, expoPort: 19082 },
}
const app = apps[which]
if (!app) {
  console.error('Usage: node scripts/mobile-web-sandbox.mjs [office|pos] [--fresh]')
  process.exit(1)
}

if (flags.includes('--fresh') || !existsSync(SANDBOX_DB)) {
  const r = spawnSync(process.execPath, [join(root, 'client', 'scripts', 'sandbox.mjs'), 'copy'], { stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

// --- Expo dev server (internal port) -------------------------------------
const env = { ...process.env, BARAKA_SANDBOX_DB: SANDBOX_DB, EXPO_PUBLIC_SANDBOX: '1' }
const expo = spawn('npx', ['expo', 'start', '--web', '--port', String(app.expoPort)], {
  cwd: join(root, 'apps', app.dir),
  env: { ...env, BROWSER: 'none' }, // we open the proxy URL ourselves
  stdio: 'inherit',
  shell: true,
})
expo.on('exit', (code) => process.exit(code ?? 0))

// --- Header-adding proxy (the URL you open) -------------------------------
const ISOLATION = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
}
const proxy = http.createServer((req, res) => {
  const upstream = http.request(
    { host: '127.0.0.1', port: app.expoPort, path: req.url, method: req.method, headers: { ...req.headers, host: `localhost:${app.expoPort}` } },
    (up) => {
      res.writeHead(up.statusCode ?? 502, { ...up.headers, ...ISOLATION })
      up.pipe(res)
    }
  )
  upstream.on('error', () => {
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8', ...ISOLATION })
    res.end('Expo dev server is still starting — reload in a few seconds.')
  })
  req.pipe(upstream)
})
// WebSockets (fast refresh, Metro events) pass straight through.
proxy.on('upgrade', (req, socket, head) => {
  const up = net.connect(app.expoPort, '127.0.0.1', () => {
    up.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`)
    for (let i = 0; i < req.rawHeaders.length; i += 2) up.write(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`)
    up.write('\r\n')
    if (head?.length) up.write(head)
    up.pipe(socket)
    socket.pipe(up)
  })
  up.on('error', () => socket.destroy())
  socket.on('error', () => up.destroy())
})
proxy.listen(app.port, () => {
  const url = `http://localhost:${app.port}`
  console.log(`\nSandbox DB: ${SANDBOX_DB}\n>>> Open ${url} (Chrome) — ${app.dir}, offline sandbox <<<\n`)
})
