// expo-sqlite (sync API) adapters for the shared packages.
import * as SQLite from 'expo-sqlite'
import type { SchemaDb } from '@baraka/db-schema'
import type { DbAdapter } from '@baraka/data'
import { runMigrations } from '@baraka/db-schema'
import { getSandboxBytes } from './webSandbox'

let db: SQLite.SQLiteDatabase | null = null

export function openDatabase(): SQLite.SQLiteDatabase {
  if (db) return db
  // Web sandbox (Chrome preview): an in-memory copy of the database, never
  // a real file — see webSandbox.tsx.
  const sandbox = getSandboxBytes()
  db = sandbox ? SQLite.deserializeDatabaseSync(sandbox) : SQLite.openDatabaseSync('baraka.db')
  if (!sandbox) db.execSync('PRAGMA journal_mode = WAL')
  db.execSync('PRAGMA foreign_keys = ON')
  const adapter = schemaAdapter(db)
  if (sandbox) {
    // The shared migrations re-run every "ALTER TABLE … ADD COLUMN" and skip
    // the ones that already exist by matching "duplicate column" in the
    // error text. expo-sqlite's web worker loses that text ("[object
    // Object]"), so in the browser sandbox check the column up front.
    const opened = db
    const exec = adapter.exec
    adapter.exec = (sql) => {
      const m = /^\s*ALTER\s+TABLE\s+["`]?(\w+)["`]?\s+ADD\s+COLUMN\s+["`]?(\w+)/i.exec(sql)
      if (m) {
        const cols = opened.getAllSync<{ name: string }>(`PRAGMA table_info(${m[1]})`)
        if (cols.some((c) => c.name.toLowerCase() === m[2].toLowerCase())) return
      }
      exec(sql)
    }
  }
  runMigrations(adapter)
  return db
}

function schemaAdapter(database: SQLite.SQLiteDatabase): SchemaDb {
  return {
    exec: (sql) => database.execSync(sql),
    all: <T,>(sql: string) => database.getAllSync<T>(sql),
    getUserVersion: () =>
      (database.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0),
    setUserVersion: (version) => database.execSync(`PRAGMA user_version = ${version}`),
    transaction: (fn) => database.withTransactionSync(fn),
  }
}

/** DbAdapter for repositories + sync engine (structurally identical shapes). */
export function createDbAdapter(): DbAdapter {
  const database = openDatabase()
  return {
    all: <T,>(sql: string, params: unknown[] = []) =>
      database.getAllSync<T>(sql, params as SQLite.SQLiteBindParams),
    get: <T,>(sql: string, params: unknown[] = []) =>
      (database.getFirstSync<T>(sql, params as SQLite.SQLiteBindParams) ?? undefined) as T | undefined,
    run: (sql: string, params: unknown[] = []) => {
      const result = database.runSync(sql, params as SQLite.SQLiteBindParams)
      return { changes: result.changes }
    },
    transaction: (fn: () => void) => database.withTransactionSync(fn),
  }
}
