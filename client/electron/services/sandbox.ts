import { session } from 'electron'
import http from 'http'
import https from 'https'

/*
 * Sandbox mode: run POS/Office against a COPY of the database with every
 * road to the real server and to real customers closed — for trying out
 * edits, deletes and new data without any of it reaching production.
 *
 * Turned on by the BARAKA_SANDBOX_DB environment variable (the copy's path),
 * set by client/scripts/sandbox.mjs. Layers, so one gap can't leak:
 *  1. the copy, never the live baraka.db (db.service);
 *  2. main-process fetch AND node http/https refuse anything but
 *     localhost — sync engine, Telegram, SMS use fetch; sign-in and
 *     reports use http/https directly;
 *  3. renderer requests (socket.io, any fetch) to non-local hosts are
 *     cancelled at the session level;
 *  4. callers skip the Telegram poller, reminder schedulers and
 *     notifications outright (see main.ts / main.office.ts).
 */

export const SANDBOX_DB: string | null = process.env.BARAKA_SANDBOX_DB?.trim() || null
export const isSandbox = SANDBOX_DB !== null

function isLocal(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol === 'file:' || u.protocol === 'devtools:' || u.protocol === 'chrome-extension:' || u.protocol === 'data:' || u.protocol === 'blob:') return true
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]'
  } catch {
    return false
  }
}

/** Main-process half: call before anything can make a request. */
export function guardMainProcessNetwork(): void {
  if (!isSandbox) return
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!isLocal(url)) {
      throw new Error(`SANDBOX: blocked network request to ${new URL(url).host}`)
    }
    return realFetch(input, init)
  }) as typeof fetch
  // auth.ipc / reports.ipc call http(s).request directly, not fetch.
  for (const mod of [http, https] as Array<typeof http>) {
    for (const fn of ['request', 'get'] as const) {
      const real = mod[fn] as (...args: unknown[]) => http.ClientRequest
      ;(mod as unknown as Record<string, unknown>)[fn] = (...args: unknown[]) => {
        const first = args[0]
        const host =
          typeof first === 'string' ? new URL(first).hostname
          : first instanceof URL ? first.hostname
          : String((first as { hostname?: string; host?: string })?.hostname ?? (first as { host?: string })?.host ?? '')
        if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host.replace(/:\d+$/, ''))) {
          throw new Error(`SANDBOX: blocked network request to ${host}`)
        }
        return real(...args)
      }
    }
  }
  console.log(`🧪 SANDBOX MODE — database copy: ${SANDBOX_DB} — remote network blocked`)
}

/** Renderer half: call once the app is ready (needs the default session). */
export function guardRendererNetwork(): void {
  if (!isSandbox) return
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isLocal(details.url) })
  })
}

export const SANDBOX_TITLE_SUFFIX = ' [SANDBOX — nusxa baza, serverga ulanmagan]'
