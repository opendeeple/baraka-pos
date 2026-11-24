#!/usr/bin/env node
// Run POS or Office against a COPY of the real database, fully offline from
// the server (see electron/services/sandbox.ts for what is blocked).
//
//   node scripts/sandbox.mjs pos            # use existing copy (make one if missing)
//   node scripts/sandbox.mjs office
//   node scripts/sandbox.mjs pos --fresh    # throw the copy away, take a new one
//   node scripts/sandbox.mjs copy           # only (re)take the copy
//
// The copy lives OUTSIDE the repo and outside the app's own data folder:
//   <Desktop>\baraka\baraka-sandbox\baraka-sandbox.db
// The live database is only ever opened read-only.
import { DatabaseSync } from 'node:sqlite'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const clientDir = resolve(here, '..')
const LIVE_DB = join(process.env.APPDATA ?? '', 'baraka-pos', 'baraka.db')
const SANDBOX_DIR = resolve(clientDir, '..', '..', 'baraka-sandbox')
const SANDBOX_DB = join(SANDBOX_DIR, 'baraka-sandbox.db')

const [target = 'pos', ...flags] = process.argv.slice(2)
const fresh = flags.includes('--fresh') || target === 'copy'

function takeCopy() {
  if (!existsSync(LIVE_DB)) throw new Error(`Live database not found: ${LIVE_DB}`)
  mkdirSync(SANDBOX_DIR, { recursive: true })
  for (const f of [SANDBOX_DB, `${SANDBOX_DB}-wal`, `${SANDBOX_DB}-shm`]) rmSync(f, { force: true })
  // VACUUM INTO writes a consistent snapshot (WAL included) from a
  // read-only handle — the live file is never written to.
  const live = new DatabaseSync(LIVE_DB, { readOnly: true })
  live.exec(`VACUUM INTO '${SANDBOX_DB.replace(/'/g, "''")}'`)
  live.close()

  // Belt and braces: point the copy's server URL at a dead local port and
  // forget any sync work queued in the live DB.
  const copy = new DatabaseSync(SANDBOX_DB)
  copy.prepare(`UPDATE settings SET meta_value = ? WHERE meta_key = 'server_url'`).run('http://127.0.0.1:9')
  for (const t of ['sync_queue_local']) {
    try { copy.exec(`DELETE FROM ${t}`) } catch { /* table name differs per schema version */ }
  }
  const count = (sql) => { try { return copy.prepare(sql).get().n } catch { return '?' } }
  console.log(`Copy taken: ${SANDBOX_DB}`)
  console.log(`  products: ${count('SELECT COUNT(*) n FROM products WHERE deleted_at IS NULL')}`
    + `, customers: ${count('SELECT COUNT(*) n FROM contacts WHERE deleted_at IS NULL')}`
    + `, sales: ${count('SELECT COUNT(*) n FROM sales')}`)
  copy.close()
}

if (fresh || !existsSync(SANDBOX_DB)) takeCopy()
else console.log(`Using existing copy: ${SANDBOX_DB} (add --fresh for a new one)`)

if (target === 'copy') process.exit(0)
if (target !== 'pos' && target !== 'office') {
  console.error('Usage: node scripts/sandbox.mjs [pos|office|copy] [--fresh]')
  process.exit(1)
}

const env = { ...process.env, BARAKA_SANDBOX_DB: SANDBOX_DB }
delete env.ELECTRON_RUN_AS_NODE // set by VS Code terminals; breaks Electron
const child = spawn('pnpm', [target === 'pos' ? 'dev:pos' : 'dev:office'], { cwd: clientDir, env, stdio: 'inherit', shell: true })
child.on('exit', (code) => process.exit(code ?? 0))
