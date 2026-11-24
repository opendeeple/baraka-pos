import type { DbAdapter } from '../adapter'
import type { EnqueueFn } from './contact.repo'

/** Grid/list row shape the POS register works with (snake_case-free). */
export interface ProductListItem {
  id: number
  name: string
  sku: string | null
  barcode: string | null
  categoryId: number | null
  productType: string
  isStockManaged: boolean
  isActive: boolean
  isFeatured: boolean
  alertQuantity: number
  imageUrl: string | null
  batchId: number | null
  price: number
  cost: number
  stock: number
  /** 'piece' (default), 'kg', or 'box' — drives the unit calculator on tap. */
  unit: string | null
  /** Box only: how many pieces one box contains. */
  unitsPerPackage: number | null
  /** Box only: the loose-piece price, when it differs from price ÷ unitsPerPackage. */
  piecePrice: number | null
}

export interface CategoryItem {
  id: number
  name: string
  parentId: number | null
  sortOrder: number
}

// A product can carry separate 'shop' and 'warehouse' product_stocks rows
// (schema v8) — the register only ever sells shop-floor stock, so both the
// batch and stock joins must pick one deterministic row each (mirrors
// desktop's client/src/screens/pos/POSScreen.tsx query) or a product with
// warehouse stock shows up twice, or with the wrong location's quantity.
const PRODUCT_SELECT = `
  SELECT p.id, p.name, p.sku, p.barcode, p.category_id, p.product_type,
         p.is_stock_managed, p.is_active, p.is_featured, p.alert_quantity, p.image_url,
         p.unit, p.units_per_package, p.piece_price,
         b.id AS batch_id, COALESCE(b.price, 0) AS price, COALESCE(b.cost, 0) AS cost,
         COALESCE(s.quantity, 0) AS stock
  FROM products p
  LEFT JOIN product_batches b ON b.id = (
    SELECT id FROM product_batches WHERE product_id = p.id AND is_active = 1 ORDER BY id DESC LIMIT 1
  )
  LEFT JOIN product_stocks s ON s.id = (
    SELECT id FROM product_stocks WHERE product_id = p.id AND batch_id = b.id AND location = 'shop' ORDER BY id DESC LIMIT 1
  )
  WHERE p.is_active = 1 AND (p.deleted_at IS NULL)`

/** Spellings a scanned code may be stored under — a phone camera reports an
 *  EAN-13 starting with 0 as a 12-digit UPC-A; typed codes may carry spaces.
 *  (Twin of app-core's barcodeCandidates; data doesn't depend on app-core.) */
function barcodeVariants(raw: string): string[] {
  const code = raw.trim().replace(/\s+/g, '')
  if (!code) return []
  const out = [code]
  if (/^\d{12}$/.test(code)) out.push(`0${code}`)
  if (/^0\d{12}$/.test(code)) out.push(code.slice(1))
  return Array.from(new Set(out))
}

function mapProduct(row: Record<string, any>): ProductListItem {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    barcode: row.barcode,
    categoryId: row.category_id,
    productType: row.product_type,
    isStockManaged: Boolean(row.is_stock_managed),
    isActive: Boolean(row.is_active),
    isFeatured: Boolean(row.is_featured),
    alertQuantity: Number(row.alert_quantity) || 0,
    imageUrl: row.image_url,
    batchId: row.batch_id,
    price: Number(row.price) || 0,
    cost: Number(row.cost) || 0,
    stock: Number(row.stock) || 0,
    unit: row.unit,
    unitsPerPackage: row.units_per_package != null ? Number(row.units_per_package) : null,
    piecePrice: row.piece_price != null ? Number(row.piece_price) : null,
  }
}

export interface ProductInput {
  name: string
  sku?: string | null
  barcode?: string | null
  categoryId?: number | null
  price: number
  cost?: number
  alertQuantity?: number
  isStockManaged?: boolean
  isActive?: boolean
}

export function createProductRepository(db: DbAdapter, uuid?: () => string, enqueue?: EnqueueFn) {
  return {
    /** Creates product + default batch + zero stock row, all enqueued for push. */
    create(input: ProductInput): { productId: number; batchId: number } {
      if (!uuid || !enqueue) throw new Error('Product repository is read-only without uuid/enqueue deps')
      const now = new Date().toISOString()
      const productSyncId = uuid()
      const batchSyncId = uuid()
      let productId = 0
      let batchId = 0
      db.transaction(() => {
        db.run(
          `INSERT INTO products (sync_id,name,sku,barcode,category_id,is_stock_managed,alert_quantity,is_active,product_type,created_at,updated_at)
           VALUES (?,?,?,?,?,?,?,?, 'simple',?,?)`,
          [
            productSyncId, input.name, input.sku ?? null, input.barcode ?? null, input.categoryId ?? null,
            input.isStockManaged === false ? 0 : 1, input.alertQuantity ?? 0, input.isActive === false ? 0 : 1,
            now, now,
          ]
        )
        productId = db.get<{ id: number }>(`SELECT id FROM products WHERE sync_id=?`, [productSyncId])!.id
        db.run(
          `INSERT INTO product_batches (sync_id,product_id,price,cost,is_active,created_at,updated_at) VALUES (?,?,?,?,1,?,?)`,
          [batchSyncId, productId, input.price, input.cost ?? 0, now, now]
        )
        batchId = db.get<{ id: number }>(`SELECT id FROM product_batches WHERE sync_id=?`, [batchSyncId])!.id
        db.run(
          `INSERT INTO product_stocks (sync_id,product_id,batch_id,quantity,updated_at) VALUES (?,?,?,0,?)`,
          [uuid(), productId, batchId, now]
        )
        enqueue('products', productSyncId, 'upsert')
        enqueue('product_batches', batchSyncId, 'upsert')
      })
      return { productId, batchId }
    },

    update(productId: number, patch: Partial<ProductInput>): void {
      if (!uuid || !enqueue) throw new Error('Product repository is read-only without uuid/enqueue deps')
      const now = new Date().toISOString()
      db.transaction(() => {
        const existing = db.get<Record<string, any>>(`SELECT * FROM products WHERE id=?`, [productId])
        if (!existing) throw new Error(`Product ${productId} not found`)
        db.run(
          `UPDATE products SET name=?, sku=?, barcode=?, category_id=?, is_stock_managed=?, is_active=?, alert_quantity=?, updated_at=? WHERE id=?`,
          [
            patch.name ?? existing.name,
            patch.sku !== undefined ? patch.sku : existing.sku,
            patch.barcode !== undefined ? patch.barcode : existing.barcode,
            patch.categoryId !== undefined ? patch.categoryId : existing.category_id,
            patch.isStockManaged !== undefined ? (patch.isStockManaged ? 1 : 0) : existing.is_stock_managed,
            patch.isActive !== undefined ? (patch.isActive ? 1 : 0) : existing.is_active,
            patch.alertQuantity !== undefined ? patch.alertQuantity : existing.alert_quantity,
            now, productId,
          ]
        )
        if (patch.price !== undefined || patch.cost !== undefined) {
          db.run(
            `UPDATE product_batches SET price=COALESCE(?, price), cost=COALESCE(?, cost), updated_at=? WHERE product_id=? AND is_active=1`,
            [patch.price ?? null, patch.cost ?? null, now, productId]
          )
        }
        enqueue('products', existing.sync_id, 'upsert')
        const batch = db.get<{ sync_id: string }>(
          `SELECT sync_id FROM product_batches WHERE product_id=? AND is_active=1 LIMIT 1`, [productId]
        )
        if (batch?.sync_id) enqueue('product_batches', batch.sync_id, 'upsert')
      })
    },
    list(opts: { search?: string; categoryId?: number; limit?: number } = {}): ProductListItem[] {
      const clauses: string[] = []
      const params: unknown[] = []
      const term = opts.search?.trim()
      if (term) {
        // Alias barcodes too — the desktop till finds a product by any code
        // registered against it, so typing one here must as well.
        clauses.push(`(p.name LIKE ? OR p.barcode LIKE ? OR p.sku LIKE ?
          OR EXISTS (SELECT 1 FROM product_barcodes pbc
                     WHERE pbc.product_id = p.id AND pbc.deleted_at IS NULL AND pbc.barcode LIKE ?))`)
        const like = `%${term}%`
        params.push(like, like, like, like)
      }
      if (opts.categoryId) {
        clauses.push(`p.category_id = ?`)
        params.push(opts.categoryId)
      }
      const where = clauses.length ? ` AND ${clauses.join(' AND ')}` : ''
      // Featured products lead the grid — fewest taps for the biggest sellers.
      // In stock (or not stock-tracked) before sold-out — then featured, then name.
      const limit = ` ORDER BY CASE WHEN p.is_stock_managed = 0 OR COALESCE(s.quantity, 0) > 0 THEN 0 ELSE 1 END,
        p.is_featured DESC, p.name LIMIT ${Math.min(opts.limit ?? 200, 1000)}`
      return db.all<Record<string, any>>(PRODUCT_SELECT + where + limit, params).map(mapProduct)
    },

    findByBarcode(barcode: string): ProductListItem | null {
      for (const code of barcodeVariants(barcode)) {
        const row = db.get<Record<string, any>>(`${PRODUCT_SELECT} AND p.barcode = ? LIMIT 1`, [code])
        if (row) return mapProduct(row)
        // Also answers to an alias barcode (an older batch's packaging, a
        // supplier's own code) registered against this product.
        const alias = db.get<{ product_id: number }>(
          `SELECT product_id FROM product_barcodes WHERE barcode = ? AND deleted_at IS NULL LIMIT 1`, [code]
        )
        if (alias) {
          const aliasRow = db.get<Record<string, any>>(`${PRODUCT_SELECT} AND p.id = ? LIMIT 1`, [alias.product_id])
          if (aliasRow) return mapProduct(aliasRow)
        }
      }
      return null
    },

    /** A weighing-scale label's product, by its PLU (stored as the
     *  product's SKU or barcode, leading zeros optional) — mirrors desktop. */
    findByPlu(pluVariants: string[]): ProductListItem | null {
      if (pluVariants.length === 0) return null
      const marks = pluVariants.map(() => '?').join(',')
      const row = db.get<Record<string, any>>(
        `${PRODUCT_SELECT} AND (p.sku IN (${marks}) OR p.barcode IN (${marks})) LIMIT 1`,
        [...pluVariants, ...pluVariants]
      )
      return row ? mapProduct(row) : null
    },

    categories(): CategoryItem[] {
      return db
        .all<Record<string, any>>(
          `SELECT id, name, parent_id, sort_order FROM collections
           WHERE collection_type = 'category' ORDER BY sort_order, name`
        )
        .map((r) => ({ id: r.id, name: r.name, parentId: r.parent_id, sortOrder: r.sort_order ?? 0 }))
    },
  }
}

export type ProductRepository = ReturnType<typeof createProductRepository>
