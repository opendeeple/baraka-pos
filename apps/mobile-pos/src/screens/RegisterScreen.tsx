import { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { fmtUZS, parseScaleBarcode, pluVariants, readScaleConfig, SCALE_SETTING_KEY } from '@baraka/app-core'
import { PULL_TABLE_ORDER } from '@baraka/sync-engine'
import { useSyncSocket } from '@baraka/mobile-shell'
import type { CategoryItem, ProductListItem } from '@baraka/data'
import { BarcodeScannerModal, Dialog, Icon, IconButton, Input, Screen, Sheet, toast, useTheme, Text } from '@baraka/mobile-ui'
import { useTranslation } from '@baraka/mobile-i18n'
import { breakpoints, opacity, radius, spacing, tileColors, type as typeScale } from '@baraka/ui-tokens'
import { getServices } from '../platform/services'
import { ProductGrid } from './register/ProductGrid'
import { CartPanel } from './register/CartPanel'
import { DiscountDialog } from './register/DiscountDialog'
import { UnitCalculatorModal, type CalculatorLine } from '../components/UnitCalculatorModal'
import { QuickAddProductModal } from '../components/QuickAddProductModal'
import { DebtorsModal } from '../components/DebtorsModal'
import { ScanConfirmModal } from '../components/ScanConfirmModal'
import type { RootStackParamList } from '../navigation'

type Props = NativeStackScreenProps<RootStackParamList, 'Register'>

export function RegisterScreen({ navigation }: Props) {
  const theme = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { repos, useCartStore, engine } = getServices()
  const { width } = useWindowDimensions()
  const twoPane = width >= breakpoints.twoPane

  const [products, setProducts] = useState<ProductListItem[]>([])
  const [categories, setCategories] = useState<CategoryItem[]>([])
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [cartOpen, setCartOpen] = useState(false)
  const [cartExpanded, setCartExpanded] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [discountOpen, setDiscountOpen] = useState(false)
  const [stockWarning, setStockWarning] = useState<{ product: ProductListItem; message: string } | null>(null)
  const [calculatorProduct, setCalculatorProduct] = useState<ProductListItem | null>(null)
  const [quickAddBarcode, setQuickAddBarcode] = useState<string | null>(null)
  const [debtorsOpen, setDebtorsOpen] = useState(false)
  const [scanConfirmProduct, setScanConfirmProduct] = useState<ProductListItem | null>(null)

  // Selector subscriptions: the coordinator needs only the cart-bar numbers,
  // not the whole store (kills the old full-screen re-render per keystroke).
  const addItem = useCartStore((s) => s.addItem)
  const cartItems = useCartStore((s) => s.items)
  const holdCart = useCartStore((s) => s.holdCart)
  const setDiscount = useCartStore((s) => s.setDiscount)
  const cartDiscount = useCartStore((s) => s.discount)
  const getSubtotal = useCartStore((s) => s.getSubtotal)
  const getTotalChargeAmount = useCartStore((s) => s.getTotalChargeAmount)
  const getFinalTotal = useCartStore((s) => s.getFinalTotal)
  const loadHeldCarts = useCartStore((s) => s.loadHeldCarts)

  const total = getFinalTotal()
  const itemCount = cartItems.reduce((s, i) => s + i.quantity, 0)

  const load = useCallback(() => {
    setProducts(repos.products.list({ search: search || undefined, categoryId: categoryId ?? undefined }))
  }, [search, categoryId])

  useEffect(() => {
    setCategories(repos.products.categories())
    loadHeldCarts()
    // Background sync cycle on entry: full pull order (users included — session
    // pushes need them for userSyncId resolution), then flush the outbox.
    const syncCycle = async () => {
      try {
        for (const table of PULL_TABLE_ORDER) {
          await engine.pullTableV2(table)
        }
        await engine.flushOutbox()
        load()
      } catch { /* offline — local data is authoritative */ }
    }
    syncCycle()
    const flushInterval = setInterval(() => { engine.flushOutbox().catch(() => {}) }, 60_000)
    return () => clearInterval(flushInterval)
  }, [])

  // Register stays mounted all day — without this, a price or stock change
  // from Office or another phone only reached it on the next remount (never,
  // in practice). Mirrors desktop POSScreen's useWebSocket(onSyncChanged).
  useSyncSocket((tables) => {
    if (tables.includes('products') || tables.includes('product_batches') || tables.includes('product_stocks')) {
      load()
    }
  })

  useEffect(load, [load])

  const doAdd = useCallback(
    (p: ProductListItem) => {
      addItem({
        productId: p.id,
        batchId: p.batchId,
        name: p.name,
        quantity: 1,
        unitPrice: p.price,
        unitCost: p.cost,
        discount: 0,
        maxStock: p.isStockManaged ? p.stock : undefined,
      } as never)
    },
    [addItem]
  )

  // Routes kg/box-priced products to the unit calculator instead of adding a
  // flat quantity of 1 — mirrors desktop's POSScreen handleProductTap.
  const addProduct = useCallback(
    (p: ProductListItem) => {
      if (!p.batchId) return
      if (p.unit === 'kg' || p.unit === 'box') {
        setCalculatorProduct(p)
        return
      }
      // The shop's rule: goods are entered into the system (received) before
      // they're sold — only what the shelf holds can go in the cart, same as
      // the desktop till.
      if (p.isStockManaged) {
        const inCart = cartItems
          .filter((i) => i.productId === p.id && i.batchId === p.batchId)
          .reduce((s, i) => s + i.quantity, 0)
        if (inCart + 1 > p.stock) {
          setStockWarning({
            product: p,
            message: p.stock <= 0
              ? t('pos.outOfStockMessage', { name: p.name })
              : t('pos.lowStockMessage', { name: p.name, stock: p.stock, inCart: inCart ? t('pos.alreadyInCart', { count: inCart }) : '' }),
          })
          return
        }
      }
      doAdd(p)
    },
    [cartItems, doAdd]
  )

  // Always adds directly with the given (possibly fractional, possibly
  // multi-line) quantity from the calculator — same stock-warning UX as a
  // flat add, just checked against the TOTAL across every line first.
  const addCalculatorLines = useCallback(
    (p: ProductListItem, lines: CalculatorLine[]) => {
      if (!p.batchId) return
      const totalQty = lines.reduce((s, l) => s + l.quantity, 0)
      if (p.isStockManaged) {
        const inCart = cartItems
          .filter((i) => i.productId === p.id && i.batchId === p.batchId)
          .reduce((s, i) => s + i.quantity, 0)
        if (inCart + totalQty > p.stock) {
          setStockWarning({
            product: p,
            message: p.stock <= 0
              ? t('pos.outOfStockMessage', { name: p.name })
              : t('pos.lowStockMessage', { name: p.name, stock: p.stock, inCart: inCart ? t('pos.alreadyInCart', { count: inCart }) : '' }),
          })
          return
        }
      }
      for (const line of lines) {
        addItem({
          productId: p.id,
          batchId: p.batchId,
          name: p.name,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          unitCost: p.cost,
          discount: 0,
          maxStock: p.isStockManaged ? p.stock : undefined,
          unitsPerPackage: p.unit === 'box' && p.unitsPerPackage ? p.unitsPerPackage : undefined,
        } as never)
      }
    },
    [cartItems, addItem]
  )

  // A scan match gets its own confirm step (photo, name, price, a quantity
  // to enter) instead of silently dropping one unit in the cart — tapping a
  // tile on the grid is already a deliberate, visible choice and stays
  // instant; a scan happens too fast to see what it hit.
  const addScanned = useCallback(
    (p: ProductListItem) => {
      if (!p.batchId) return
      if (p.unit === 'kg' || p.unit === 'box') {
        setCalculatorProduct(p)
        return
      }
      setScanConfirmProduct(p)
    },
    []
  )

  /** Exact lookup for a scanned/typed code. Returns true when the code was
   *  handled (found, or recognised as a scale label) — false means "unknown
   *  code", which offers quick-add. Mirrors desktop handleBarcodeScanned. */
  function submitBarcode(code: string): boolean {
    const hit = repos.products.findByBarcode(code)
    if (hit) {
      addScanned(hit)
      return true
    }
    // A weighing-scale label: product by PLU, weight straight into the cart.
    const scale = parseScaleBarcode(code.trim(), readScaleConfig(repos.settings.get(SCALE_SETTING_KEY)))
    if (!scale) return false
    const weighed = repos.products.findByPlu(pluVariants(scale.plu))
    if (!weighed) {
      toast.error(t('pos.scalePluNotFound', { plu: scale.plu }))
      return true // it was a scale label — don't offer to create a product from it
    }
    addCalculatorLines(weighed, [{ quantity: scale.weightKg, unitPrice: weighed.price }])
    return true
  }

  const gridPane = (
    <View style={styles.gridPane}>
      <View style={styles.searchRow}>
        <Input
          value={search}
          onChangeText={setSearch}
          placeholder={t('pos.searchPlaceholder')}
          returnKeyType="search"
          left={<Icon name="search" size={16} color={theme.textFaint} />}
          containerStyle={styles.searchWrap}
          onSubmitEditing={() => {
            if (submitBarcode(search)) setSearch('')
            else if (search.trim()) setQuickAddBarcode(search.trim())
          }}
        />
        <IconButton
          icon="scan"
          size={24}
          color={tileColors(theme, 'violet').fg}
          style={[styles.toolBtn, { backgroundColor: tileColors(theme, 'violet').bg }]}
          accessibilityLabel={t('common.scan')}
          onPress={() => setScannerOpen(true)}
        />
        <IconButton
          icon="banknote"
          size={24}
          color={tileColors(theme, 'orange').fg}
          style={[styles.toolBtn, { backgroundColor: tileColors(theme, 'orange').bg }]}
          accessibilityLabel={t('pos.debtors')}
          onPress={() => setDebtorsOpen(true)}
        />
      </View>
      <ProductGrid
        products={products}
        categories={categories}
        categoryId={categoryId}
        onCategory={setCategoryId}
        onAdd={addProduct}
        twoPane={twoPane}
      />
    </View>
  )

  const modals = (
    <>
      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={(code) => {
          if (!submitBarcode(code)) {
            setScannerOpen(false)
            setQuickAddBarcode(code.trim())
          }
        }}
      />
      <DiscountDialog
        visible={discountOpen}
        initial={cartDiscount}
        maxAmount={getSubtotal() + getTotalChargeAmount()}
        onApply={(v) => { setDiscount(v); setDiscountOpen(false) }}
        onClose={() => setDiscountOpen(false)}
      />
      <Dialog
        visible={stockWarning !== null}
        onClose={() => setStockWarning(null)}
        title={t('pos.stockWarningTitle')}
        message={stockWarning?.message ?? ''}
        actions={[{ label: t('common.ok'), tone: 'primary', onPress: () => setStockWarning(null) }]}
      />
      {calculatorProduct && (
        <UnitCalculatorModal
          product={calculatorProduct}
          onClose={() => setCalculatorProduct(null)}
          onAdd={(lines) => {
            addCalculatorLines(calculatorProduct, lines)
            setCalculatorProduct(null)
          }}
        />
      )}
      {scanConfirmProduct && (
        <ScanConfirmModal
          product={scanConfirmProduct}
          inCartQty={cartItems
            .filter((i) => i.productId === scanConfirmProduct.id && i.batchId === scanConfirmProduct.batchId)
            .reduce((s, i) => s + i.quantity, 0)}
          onClose={() => setScanConfirmProduct(null)}
          onConfirm={(qty) => {
            addItem({
              productId: scanConfirmProduct.id,
              batchId: scanConfirmProduct.batchId,
              name: scanConfirmProduct.name,
              quantity: qty,
              unitPrice: scanConfirmProduct.price,
              unitCost: scanConfirmProduct.cost,
              discount: 0,
              maxStock: scanConfirmProduct.isStockManaged ? scanConfirmProduct.stock : undefined,
            } as never)
            setScanConfirmProduct(null)
          }}
        />
      )}
      {quickAddBarcode !== null && (
        <QuickAddProductModal
          barcode={quickAddBarcode}
          onClose={() => setQuickAddBarcode(null)}
          onCreated={(product) => {
            setQuickAddBarcode(null)
            addProduct(product)
            load()
          }}
        />
      )}
      {debtorsOpen && <DebtorsModal onClose={() => setDebtorsOpen(false)} />}
    </>
  )

  if (twoPane) {
    return (
      <Screen padded={false}>
        <View style={styles.containerRow}>
          {gridPane}
          <View style={[styles.cartPane, { backgroundColor: theme.surface, borderLeftColor: theme.border }]}>
            <CartPanel
              onPay={() => navigation.navigate('Payment')}
              onHold={() => holdCart()}
              onDiscountPress={() => setDiscountOpen(true)}
            />
          </View>
        </View>
        {modals}
      </Screen>
    )
  }

  return (
    <Screen padded={false}>
      {gridPane}
      {/* Safe-area aware floating cart bar (used to clip under the gesture bar). */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('pos.openCart', { count: itemCount, amount: fmtUZS(total) })}
        onPress={() => setCartOpen(true)}
        style={({ pressed }) => [
          styles.cartBar,
          { backgroundColor: theme.primary, shadowColor: theme.primary, bottom: Math.max(insets.bottom, spacing.md) },
          pressed && { opacity: opacity.pressed },
        ]}
      >
        <View style={styles.cartBarLeft}>
          <View style={styles.cartIcon}>
            <Icon name="cart" size={20} color={theme.onPrimary} />
          </View>
          <Text style={[typeScale.md, styles.shrink, { color: theme.onPrimary, fontWeight: '700' }]} numberOfLines={1}>
            {t('pos.itemsCount', { count: itemCount })}
          </Text>
        </View>
        <Text
          style={[typeScale.moneyLg, styles.cartBarTotal, { color: theme.onPrimary }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {fmtUZS(total)}
        </Text>
      </Pressable>
      <Sheet
        visible={cartOpen}
        onClose={() => setCartOpen(false)}
        expandable
        onExpandChange={setCartExpanded}
      >
        <CartPanel
          onPay={() => { setCartOpen(false); navigation.navigate('Payment') }}
          onHold={() => { holdCart(); setCartOpen(false) }}
          onDiscountPress={() => setDiscountOpen(true)}
          expanded={cartExpanded}
        />
      </Sheet>
      {modals}
    </Screen>
  )
}

const styles = StyleSheet.create({
  containerRow: { flex: 1, flexDirection: 'row' },
  gridPane: { flex: 1, padding: spacing.md },
  searchRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm, alignItems: 'center' },
  searchWrap: { flex: 1 },
  toolBtn: { borderRadius: radius.md, width: 48, height: 48 },
  cartIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  cartPane: { width: 360, borderLeftWidth: 1, padding: spacing.lg },
  cartBar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    elevation: 6,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
  },
  cartBarLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  cartBarTotal: { flexShrink: 0, maxWidth: '60%' },
  shrink: { flexShrink: 1 },
})
