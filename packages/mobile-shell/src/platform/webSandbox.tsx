import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Platform, Text, View } from 'react-native'
import * as SQLite from 'expo-sqlite'

/*
 * Browser sandbox: the mobile apps running in Chrome (`expo start --web`)
 * on a COPY of the database, cut off from the real server — for checking
 * UI and data handling on a PC. Only active when BOTH hold:
 *   - Platform.OS === 'web' (never on a phone build), and
 *   - EXPO_PUBLIC_SANDBOX === '1' (set by scripts/mobile-web-sandbox.mjs).
 * The copy is served by the Metro dev server at /__sandbox.db and opened IN
 * MEMORY — a page reload starts again from the untouched copy.
 */

export const isWebSandbox = Platform.OS === 'web' && process.env.EXPO_PUBLIC_SANDBOX === '1'

let sandboxBytes: Uint8Array | null = null

/** The copy's bytes, once loaded — database.ts opens these instead of a file. */
export function getSandboxBytes(): Uint8Array | null {
  return sandboxBytes
}

function isLocal(url: string): boolean {
  try {
    const u = new URL(url, window.location.href)
    if (['data:', 'blob:'].includes(u.protocol)) return true
    return u.hostname === window.location.hostname || u.hostname === 'localhost' || u.hostname === '127.0.0.1'
  } catch {
    return false
  }
}

/** Every browser road to another host — fetch, XHR (socket.io polling), WebSocket — refuses. */
function blockRemoteNetwork(): void {
  const w = window as unknown as {
    fetch: typeof fetch
    XMLHttpRequest: typeof XMLHttpRequest
    WebSocket: typeof WebSocket
  }
  const realFetch = w.fetch.bind(window)
  w.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!isLocal(url)) return Promise.reject(new TypeError(`SANDBOX: blocked request to ${url}`))
    return realFetch(input, init)
  }) as typeof fetch

  const realOpen = w.XMLHttpRequest.prototype.open
  w.XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    if (!isLocal(String(url))) throw new TypeError(`SANDBOX: blocked request to ${String(url)}`)
    return (realOpen as (...a: unknown[]) => void).call(this, method, url, ...rest)
  } as typeof realOpen

  const RealWS = w.WebSocket
  w.WebSocket = class extends RealWS {
    constructor(url: string | URL, protocols?: string | string[]) {
      if (!isLocal(String(url))) throw new TypeError(`SANDBOX: blocked WebSocket to ${String(url)}`)
      super(url, protocols)
    }
  } as typeof WebSocket
}

async function prepare(): Promise<void> {
  blockRemoteNetwork()
  // expo-sqlite's web sync calls spin on Atomics while a worker answers;
  // with Atomics.pause (recent Chrome) the spin gives up after ~1M pauses —
  // shorter than the first call, which also loads the SQLite WASM — and
  // throws "Sync operation timeout". Without it, the limit is ~1000x longer.
  // Sandbox-only: phone builds never run this file's code.
  const atomics = Atomics as unknown as { pause?: unknown }
  if (typeof atomics.pause === 'function') delete atomics.pause
  // Warm the worker + WASM asynchronously so the app's first (synchronous)
  // open doesn't pay for the load.
  const warm = await SQLite.openDatabaseAsync(':memory:')
  await warm.closeAsync()
  const res = await fetch('/__sandbox.db', { cache: 'no-store' })
  if (!res.ok) throw new Error(`Sandbox database not served (${res.status}) — start with scripts/mobile-web-sandbox.mjs`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  // The copy comes from a WAL-mode file (header bytes 18/19 = 2). SQLite
  // can't deserialize a WAL image into memory — it reads as an EMPTY
  // database, and migrations then fail re-creating what's already there.
  // Mark the in-memory image as rollback-journal (1); the file is untouched.
  if (bytes.length > 19 && bytes[18] === 2 && bytes[19] === 2) {
    bytes[18] = 1
    bytes[19] = 1
  }
  sandboxBytes = bytes
}

/**
 * Wraps the app: in the web sandbox, loads the database copy before the
 * app (which opens the DB synchronously on mount) renders, and pins a
 * banner on top so nobody mistakes it for the real thing. Elsewhere it
 * renders children untouched.
 */
export function SandboxGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | string>(isWebSandbox ? 'loading' : 'ready')

  useEffect(() => {
    if (!isWebSandbox) return
    prepare()
      .then(() => setState('ready'))
      .catch((e) => {
        console.error('SANDBOX prepare failed', e)
        setState(e instanceof Error ? e.message : (() => { try { return JSON.stringify(e) } catch { return String(e) } })())
      })
  }, [])

  if (!isWebSandbox) return <>{children}</>
  if (state === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0f1117' }}>
        <ActivityIndicator color="#f97316" size="large" />
      </View>
    )
  }
  if (state !== 'ready') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#0f1117' }}>
        <Text style={{ color: '#ef4444', textAlign: 'center' }}>{state}</Text>
      </View>
    )
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#b91c1c', paddingVertical: 4, paddingHorizontal: 8 }}>
        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', textAlign: 'center' }}>
          SANDBOX — nusxa baza, serverga ulanmagan · sahifa yangilansa nusxa tiklanadi
        </Text>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  )
}
