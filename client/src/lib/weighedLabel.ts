import { v4 as uuidv4 } from 'uuid'
import {
  DEFAULT_SCALE_CONFIG, SCALE_SETTING_KEY, ean13CheckDigit, parseScaleBarcode, readScaleConfig, type ScaleConfig,
} from './scaleBarcode'

/*
 * Weighed-goods stickers printed by BarakaPOS itself — the job a
 * label-printing scale does in a supermarket, for shops that only have an
 * ordinary scale. Weigh the goods, type the weight, and the sticker carries
 * an EAN-13 in the same scale-label format the tills already decode
 * (prefix + PLU + weight + check digit — see scaleBarcode.ts): scanning it
 * puts that product into the cart with that exact weight, priced at the
 * product's current per-kg price.
 */

/** Prefix for our own weighed labels: "20" is avoided where possible —
 *  generateInternalBarcode() mints whole-product codes in "20…". */
export function pickPrefix(cfg: ScaleConfig): string {
  return cfg.prefixes.find((p) => p === '22') ?? cfg.prefixes.find((p) => p !== '20') ?? cfg.prefixes[0] ?? '22'
}

/** Biggest weight the label's digits can hold, in kg. */
export function maxWeightKg(cfg: ScaleConfig, prefix: string): number {
  const digits = 12 - prefix.length - cfg.pluLength
  return (10 ** digits - 1) / 10 ** cfg.weightDecimals
}

/** The scale-format EAN-13 for this PLU and weight; null if it can't be encoded. */
export function buildScaleCode(plu: string, weightKg: number, cfg: ScaleConfig, prefix = pickPrefix(cfg)): string | null {
  if (!/^\d+$/.test(plu) || plu.length > cfg.pluLength) return null
  const weightDigits = 12 - prefix.length - cfg.pluLength
  if (weightDigits <= 0) return null
  const units = Math.round(weightKg * 10 ** cfg.weightDecimals)
  if (!(units > 0) || String(units).length > weightDigits) return null
  const first12 = prefix + plu.padStart(cfg.pluLength, '0') + String(units).padStart(weightDigits, '0')
  const code = first12 + ean13CheckDigit(first12)
  // Round-trip through the same decoder the tills use — never print a code
  // they would read differently.
  const back = parseScaleBarcode(code, { ...cfg, enabled: true })
  if (!back || Number(back.plu) !== Number(plu) || Math.abs(back.weightKg - weightKg) > 0.0005) return null
  return code
}

/** The store's scale config, switched ON (and saved + synced) if it wasn't —
 *  otherwise the tills would ignore the very labels printed here. */
export async function ensureScaleDecoding(): Promise<ScaleConfig> {
  const [row] = await window.electronAPI.db.query(
    `SELECT meta_value, sync_id FROM settings WHERE meta_key = ?`, [SCALE_SETTING_KEY]
  ) as Array<{ meta_value: string; sync_id: string | null }>
  const cfg = readScaleConfig(row?.meta_value)
  if (cfg.enabled) return cfg
  const next: ScaleConfig = { ...DEFAULT_SCALE_CONFIG, ...cfg, enabled: true }
  const now = new Date().toISOString()
  const syncId = row?.sync_id ?? uuidv4()
  if (row) {
    await window.electronAPI.db.exec(
      `UPDATE settings SET meta_value = ?, updated_at = ?, sync_id = ? WHERE meta_key = ?`,
      [JSON.stringify(next), now, syncId, SCALE_SETTING_KEY]
    )
  } else {
    await window.electronAPI.db.exec(
      `INSERT INTO settings (meta_key, meta_value, created_at, updated_at, sync_id) VALUES (?,?,?,?,?)`,
      [SCALE_SETTING_KEY, JSON.stringify(next), now, now, syncId]
    )
  }
  await window.electronAPI.sync.enqueue('settings', syncId, 'upsert')
  return next
}

export type PluResult =
  | { ok: true; plu: string; assigned: boolean }
  | { ok: false; reason: 'nonNumericSku' | 'tooLong' | 'duplicate'; other?: string }

/**
 * The product's PLU: its "Kod / tarozi PLU" (sku) when that is already a
 * short number used by no other product; when the field is empty, the next
 * free number is assigned and saved (synced). A non-numeric sku is left
 * alone — the user decides what to do with it.
 */
export async function ensurePlu(
  product: { id: number; sku: string | null; sync_id: string | null },
  cfg: ScaleConfig
): Promise<PluResult> {
  const sku = (product.sku ?? '').trim()
  const clash = async (plu: string) => {
    const variants = Array.from(new Set([plu, String(Number(plu))]))
    const marks = variants.map(() => '?').join(',')
    const [row] = await window.electronAPI.db.query(
      `SELECT name FROM products WHERE id != ? AND deleted_at IS NULL AND (sku IN (${marks}) OR barcode IN (${marks})) LIMIT 1`,
      [product.id, ...variants, ...variants]
    ) as Array<{ name: string }>
    return row?.name ?? null
  }

  if (sku) {
    if (!/^\d+$/.test(sku)) return { ok: false, reason: 'nonNumericSku' }
    if (String(Number(sku)).length > cfg.pluLength) return { ok: false, reason: 'tooLong' }
    const other = await clash(sku)
    if (other) return { ok: false, reason: 'duplicate', other }
    return { ok: true, plu: sku, assigned: false }
  }

  // Next free number above every numeric code already in use.
  const rows = await window.electronAPI.db.query(
    `SELECT sku AS v FROM products WHERE deleted_at IS NULL AND sku GLOB '[0-9]*' AND sku NOT GLOB '*[^0-9]*'`, []
  ) as Array<{ v: string }>
  let next = rows.reduce((m, r) => (String(Number(r.v)).length <= cfg.pluLength ? Math.max(m, Number(r.v)) : m), 0) + 1
  while (await clash(String(next))) next++
  const plu = String(next)
  if (plu.length > cfg.pluLength) return { ok: false, reason: 'tooLong' }
  await window.electronAPI.db.exec(
    `UPDATE products SET sku = ?, updated_at = ? WHERE id = ?`, [plu, new Date().toISOString(), product.id]
  )
  if (product.sync_id) await window.electronAPI.sync.enqueue('products', product.sync_id, 'upsert')
  return { ok: true, plu, assigned: true }
}
