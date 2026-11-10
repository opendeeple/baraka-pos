import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Search, Scale, Printer, Minus, Plus } from 'lucide-react'
import { Modal, Button } from '../ui'
import { fmtUZS } from '../../lib/currency'
import { useAuthStore } from '../../store/auth.store'
import { useBarcodeScanner } from '../../hooks/useBarcode'
import { labelGeometry, loadLabelSize, weighedLabelHtml, DEFAULT_LABEL_SIZE, type LabelSize } from '../../lib/labels'
import { loadBarcodeAliasMap } from '../../lib/productBarcodes'
import { parseScaleBarcode, pluVariants, type ScaleConfig } from '../../lib/scaleBarcode'
import { buildScaleCode, ensurePlu, ensureScaleDecoding, maxWeightKg, pickPrefix } from '../../lib/weighedLabel'

interface Row {
  id: number; name: string; barcode: string | null; sku: string | null; sync_id: string | null; price: number
}

const QUICK_GRAMS = [100, 200, 250, 500, 1000]

/**
 * Weighed-goods stickers from an ordinary scale: pick a per-kg product
 * (scan its barcode or search), type the weight, print — the sticker's
 * barcode carries product + weight, so the till rings up the exact amount.
 * Built for a counter rhythm: after each print the weight clears and the
 * product stays picked for the next customer.
 */
export function WeighedLabelModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { store } = useAuthStore()
  const [products, setProducts] = useState<Row[]>([])
  const [aliasMap, setAliasMap] = useState<Map<string, number>>(new Map())
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<Row | null>(null)
  const [plu, setPlu] = useState<string | null>(null)
  const [pluError, setPluError] = useState<string | null>(null)
  const [grams, setGrams] = useState('')
  const [copies, setCopies] = useState(1)
  const [cfg, setCfg] = useState<ScaleConfig | null>(null)
  const [size, setSize] = useState<LabelSize>(DEFAULT_LABEL_SIZE)
  const [printing, setPrinting] = useState(false)
  const weightRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadLabelSize().then(setSize)
    loadBarcodeAliasMap().then(setAliasMap)
    // Labels printed here are useless unless the tills decode them.
    ensureScaleDecoding().then(setCfg).catch(() => toast.error(t('weighed.scaleSettingFailed')))
    window.electronAPI.db.query(
      `SELECT p.id, p.name, p.barcode, p.sku, p.sync_id, COALESCE(pb.price, 0) AS price
       FROM products p
       LEFT JOIN product_batches pb ON pb.id = (SELECT id FROM product_batches WHERE product_id = p.id AND is_active = 1 ORDER BY id DESC LIMIT 1)
       WHERE p.deleted_at IS NULL AND p.is_active = 1 AND p.unit = 'kg' ORDER BY p.name`, []
    ).then((rows) => setProducts((rows as Row[]).map((r) => ({ ...r, price: Number(r.price) }))))
  }, [])

  const catalog = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return products
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.barcode === search.trim() || p.sku === search.trim())
  }, [search, products])

  async function pick(p: Row) {
    setPicked(p)
    setGrams('')
    setPlu(null)
    setPluError(null)
    if (!cfg) return
    const res = await ensurePlu(p, cfg)
    if (res.ok) {
      setPlu(res.plu)
      if (res.assigned) {
        setPicked({ ...p, sku: res.plu })
        setProducts((prev) => prev.map((r) => (r.id === p.id ? { ...r, sku: res.plu } : r)))
        toast.success(t('weighed.pluAssigned', { plu: res.plu, name: p.name }))
      }
    } else {
      setPluError(
        res.reason === 'nonNumericSku' ? t('weighed.pluNonNumeric', { sku: p.sku })
        : res.reason === 'tooLong' ? t('weighed.pluTooLong', { len: cfg.pluLength })
        : t('weighed.pluDuplicate', { other: res.other ?? '' })
      )
    }
    setTimeout(() => weightRef.current?.focus(), 0)
  }

  // Re-pick once the config has loaded (a product picked before that has no PLU yet).
  useEffect(() => { if (cfg && picked && !plu && !pluError) pick(picked) }, [cfg])

  useBarcodeScanner((code) => {
    let p = products.find((r) => r.barcode === code) ?? products.find((r) => r.id === aliasMap.get(code))
    // Scanning an already-printed weighed sticker picks its product too.
    if (!p && cfg) {
      const scale = parseScaleBarcode(code, cfg)
      if (scale) {
        const vs = pluVariants(scale.plu)
        p = products.find((r) => (r.sku && vs.includes(r.sku)) || (r.barcode && vs.includes(r.barcode)))
      }
    }
    if (p) pick(p)
    else toast.error(t('weighed.notAKgProduct', { code }))
  })

  const weightKg = Number(grams) > 0 ? Number(grams) / 1000 : 0
  const prefix = cfg ? pickPrefix(cfg) : '22'
  const limitKg = cfg ? maxWeightKg(cfg, prefix) : 99.999
  const code = picked && plu && cfg && weightKg > 0 && weightKg <= limitKg ? buildScaleCode(plu, weightKg, cfg, prefix) : null
  const total = picked ? Math.round(weightKg * picked.price) : 0
  const tooHeavy = weightKg > limitKg

  const html = () => weighedLabelHtml(
    { name: picked!.name, code: code!, weightKg, pricePerKg: picked!.price, copies },
    size,
    {
      storeName: store?.name ?? '',
      currency: t('labels.currency'),
      perKg: t('labels.perKg'),
      kg: t('weighed.kg'),
      date: new Date().toLocaleDateString('ru-RU'),
    }
  )

  async function print() {
    if (!picked || !code || printing) return
    if (picked.price <= 0) { toast.error(t('weighed.noPrice')); return }
    setPrinting(true)
    try {
      const res = await window.electronAPI.printer.printBadge(html(), labelGeometry(size))
      if (res.success) {
        toast.success(t('weighed.printed', { kg: weightKg.toFixed(3), total: fmtUZS(total) }))
        setGrams('')
        setCopies(1)
        weightRef.current?.focus()
      } else if (res.error) toast.error(res.error)
    } finally { setPrinting(false) }
  }

  const dims = labelGeometry(size)
  const previewScale = Math.min(1, 80 / dims.w)

  return (
    <Modal open onClose={onClose} title={t('weighed.title')} maxWidth="max-w-5xl"
      footer={
        <div className="w-full flex items-center gap-3">
          <span className="flex-1 text-sm text-gray-400">{t('weighed.footerHint')}</span>
          <Button variant="secondary" className="w-40" onClick={onClose}>{t('common.close')}</Button>
          <Button className="w-56" icon={Printer} onClick={print} loading={printing} disabled={!code || !picked || picked.price <= 0}>
            {t('weighed.print')}
          </Button>
        </div>
      }>
      <div className="p-5 grid grid-cols-12 gap-4">
        {/* kg products */}
        <div className="col-span-5 flex flex-col min-h-0">
          <div className="relative mb-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('weighed.searchOrScan')}
              className="w-full bg-dark-card border border-dark-border rounded-lg pl-9 pr-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary" />
          </div>
          <div className="h-[50vh] overflow-y-auto space-y-1.5 pr-1">
            {catalog.length === 0 && <p className="text-center text-gray-500 text-sm py-12">{t('weighed.noKgProducts')}</p>}
            {catalog.map((p) => (
              <button key={p.id} onClick={() => pick(p)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left ${picked?.id === p.id ? 'border-primary bg-primary/10' : 'border-dark-border bg-dark-card'}`}>
                <div className="min-w-0">
                  <p className="text-white text-sm font-medium truncate">{p.name}</p>
                  <p className="text-xs text-gray-500">
                    UZS {fmtUZS(p.price)} / {t('weighed.kg')}{p.sku ? ` · PLU ${p.sku}` : ''}
                  </p>
                </div>
                <Scale size={16} className="shrink-0 text-gray-500" />
              </button>
            ))}
          </div>
        </div>

        {/* weight + result */}
        <div className="col-span-7 space-y-4">
          {!picked ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-gray-500 py-16 gap-2">
              <Scale size={36} />
              <p className="text-sm">{t('weighed.pickHint')}</p>
            </div>
          ) : (
            <>
              <div>
                <p className="text-white text-lg font-semibold">{picked.name}</p>
                <p className="text-sm text-gray-400">
                  UZS {fmtUZS(picked.price)} / {t('weighed.kg')}{plu ? ` · PLU ${plu}` : ''}
                </p>
                {pluError && <p className="mt-2 text-sm text-yellow-400">{pluError}</p>}
                {picked.price <= 0 && <p className="mt-2 text-sm text-yellow-400">{t('weighed.noPrice')}</p>}
              </div>

              <div>
                <label className="text-xs text-gray-400 mb-1 block">{t('weighed.weightGrams')}</label>
                <div className="flex items-center gap-3">
                  <input
                    ref={weightRef}
                    autoFocus
                    inputMode="numeric"
                    value={grams}
                    onChange={(e) => setGrams(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    onKeyDown={(e) => { if (e.key === 'Enter') print() }}
                    placeholder="200"
                    className="w-48 bg-dark-card border border-dark-border rounded-lg px-4 py-3 text-2xl font-bold text-white focus:outline-none focus:border-primary"
                  />
                  <span className="text-gray-400 text-lg">{t('weighed.grams')}</span>
                  {weightKg > 0 && <span className="text-gray-500">= {weightKg.toFixed(3)} {t('weighed.kg')}</span>}
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {QUICK_GRAMS.map((g) => (
                    <button key={g} onClick={() => { setGrams(String(g)); weightRef.current?.focus() }}
                      className="h-9 px-3 rounded-lg border border-dark-border text-sm text-gray-300 hover:text-white">
                      {g >= 1000 ? `${g / 1000} ${t('weighed.kg')}` : `${g} ${t('weighed.grams')}`}
                    </button>
                  ))}
                </div>
                {tooHeavy && <p className="mt-2 text-sm text-red-400">{t('weighed.tooHeavy', { max: limitKg })}</p>}
              </div>

              <div className="flex items-end justify-between gap-4 rounded-xl border border-dark-border bg-dark-card p-4">
                <div>
                  <p className="text-xs text-gray-400">{t('weighed.total')}</p>
                  <p className="text-3xl font-extrabold text-white">UZS {fmtUZS(total)}</p>
                  {weightKg > 0 && (
                    <p className="text-xs text-gray-500 mt-1">{weightKg.toFixed(3)} {t('weighed.kg')} × {fmtUZS(picked.price)}</p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-400 mr-1">{t('weighed.copies')}</span>
                  <button onClick={() => setCopies((c) => Math.max(1, c - 1))}
                    className="w-9 h-9 flex items-center justify-center rounded-lg border border-dark-border text-gray-300"><Minus size={14} /></button>
                  <span className="w-8 text-center text-white text-sm">{copies}</span>
                  <button onClick={() => setCopies((c) => Math.min(20, c + 1))}
                    className="w-9 h-9 flex items-center justify-center rounded-lg border border-dark-border text-gray-300"><Plus size={14} /></button>
                </div>
              </div>

              {code && (
                <div>
                  <p className="text-xs text-gray-400 mb-1">{t('labels.preview')} · {code}</p>
                  <div className="bg-white rounded-lg overflow-hidden inline-block" style={{ width: `${dims.w * previewScale}mm`, height: `${dims.h * previewScale}mm` }}>
                    <iframe title="weighed-label" srcDoc={html()}
                      style={{ width: `${dims.w}mm`, height: `${dims.h}mm`, border: 0, transform: `scale(${previewScale})`, transformOrigin: 'top left' }} />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
