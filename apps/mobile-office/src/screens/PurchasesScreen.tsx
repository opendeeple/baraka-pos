import { useCallback, useState } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { fmtUZS } from '@baraka/app-core'
import type { OrderLineInput, ProductListItem, PurchaseItemRow, PurchaseListItem, StockLocation } from '@baraka/data'
import {
  Badge,
  Button,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  Input,
  ListRow,
  Screen,
  Sheet,
  toast,
  useTheme,
  Text,
} from '@baraka/mobile-ui'
import { useTranslation } from '@baraka/mobile-i18n'
import { spacing, type as typeScale } from '@baraka/ui-tokens'
import { getServices } from '../platform/services'
import { useAuthStore } from '../platform/authStore'

interface CartLine {
  productId: number
  batchId: number
  name: string
  qty: number
  unitCost: number
}

export function PurchasesScreen() {
  const theme = useTheme()
  const { t } = useTranslation()
  const { repos, engine } = getServices()
  const { user, store } = useAuthStore()
  const [orders, setOrders] = useState<PurchaseListItem[]>([])
  const [newOrderOpen, setNewOrderOpen] = useState(false)
  const [receiveTarget, setReceiveTarget] = useState<PurchaseListItem | null>(null)
  const [viewTarget, setViewTarget] = useState<PurchaseListItem | null>(null)

  const load = useCallback(() => {
    setOrders(repos.purchases.list(100))
  }, [])

  useFocusEffect(load)

  function afterMutate() {
    engine.flushOutbox().catch(() => {})
    load()
  }

  return (
    <Screen padded={false}>
      <View style={styles.toolbar}>
        <Button title={t('purchases.newOrder')} icon="plus" onPress={() => setNewOrderOpen(true)} fullWidth />
      </View>

      <FlatList
        data={orders}
        keyExtractor={(o) => String(o.id)}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <ListRow
            icon="truck"
            tone={item.status === 'received' ? 'green' : 'amber'}
            title={item.referenceNumber ?? `#${item.id}`}
            subtitle={`${item.vendorName ?? t('purchases.noSupplier')} · ${String(item.createdAt).slice(0, 16).replace('T', ' ')}`}
            onPress={() => (item.status === 'pending' ? setReceiveTarget(item) : setViewTarget(item))}
            meta={
              <Badge
                label={item.status === 'received' ? t('purchases.received') : t('purchases.pending')}
                tone={item.status === 'received' ? 'success' : 'warning'}
              />
            }
            right={
              <Text style={[typeScale.money, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
                {fmtUZS(item.totalAmount)}
              </Text>
            }
          />
        )}
        ListEmptyComponent={<EmptyState icon="truck" title={t('purchases.noneYet')} message={t('purchases.emptyHint')} />}
      />

      {newOrderOpen && (
        <NewOrderSheet
          onClose={() => setNewOrderOpen(false)}
          onCreate={(lines) => {
            repos.purchases.create(lines, { storeId: store?.id ?? 1, userId: user?.id ?? 1 })
            setNewOrderOpen(false)
            afterMutate()
            toast.success(t('purchases.created'))
          }}
        />
      )}

      {receiveTarget && (
        <ReceiveOrderSheet
          order={receiveTarget}
          onClose={() => setReceiveTarget(null)}
          onReceived={(location, checks) => {
            try {
              repos.purchases.receive(receiveTarget.id, location, checks, user?.id ?? 1)
              setReceiveTarget(null)
              afterMutate()
              toast.success(t('purchases.receivedToast'))
            } catch (err) {
              toast.error(err instanceof Error ? err.message : t('purchases.receiveFailed'))
            }
          }}
        />
      )}

      {viewTarget && (
        <OrderDetailSheet order={viewTarget} onClose={() => setViewTarget(null)} />
      )}
    </Screen>
  )
}

function NewOrderSheet({ onClose, onCreate }: { onClose: () => void; onCreate: (lines: OrderLineInput[]) => void }) {
  const theme = useTheme()
  const { t } = useTranslation()
  const { repos } = getServices()
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<ProductListItem[]>(() => repos.products.list({ limit: 60 }))
  const [cart, setCart] = useState<CartLine[]>([])
  const [qtyTarget, setQtyTarget] = useState<ProductListItem | null>(null)

  function runSearch(v: string) {
    setSearch(v)
    setResults(repos.products.list({ search: v.trim() || undefined, limit: 60 }))
  }

  const total = cart.reduce((s, l) => s + l.qty * l.unitCost, 0)

  return (
    <Sheet
      visible
      onClose={onClose}
      title={t('purchases.newOrder')}
      footer={
        <View>
          <View style={[styles.totalRow, { borderTopColor: theme.border }]}>
            <Text style={[typeScale.md, { color: theme.textMuted }]}>{t('purchases.orderTotal')}</Text>
            <Text style={[typeScale.moneyLg, styles.totalValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {fmtUZS(total)}
            </Text>
          </View>
        <View style={styles.actions}>
          <Button title={t('common.cancel')} variant="secondary" onPress={onClose} style={styles.flex1} />
          <Button
            title={t('purchases.createOrderShort')}
            disabled={cart.length === 0}
            onPress={() => onCreate(cart.map((l) => ({ productId: l.productId, batchId: l.batchId, qty: l.qty, unitCost: l.unitCost })))}
            style={styles.flex2}
          />
        </View>
        </View>
      }
    >
      {/* Order lines first (once there are any), then the catalogue: the
          product list is always there to tap — search only narrows it. */}
      {cart.length > 0 && (
        <View style={styles.cartSection}>
          <Text style={[typeScale.sm, { color: theme.textMuted, fontWeight: '600' }]}>{t('purchases.orderLines')}</Text>
          {cart.map((l) => (
            <View key={l.productId} style={[styles.cartRow, { borderColor: theme.border }]}>
              <View style={styles.flex1}>
                <Text style={[typeScale.sm, { color: theme.text, fontWeight: '600' }]} numberOfLines={2}>{l.name}</Text>
                <Text style={[typeScale.xs, { color: theme.textMuted }]}>{l.qty} × {fmtUZS(l.unitCost)}</Text>
              </View>
              <Text style={[typeScale.sm, { color: theme.text, fontWeight: '700' }]}>{fmtUZS(l.qty * l.unitCost)}</Text>
              <IconButton
                icon="x"
                size={20}
                color={theme.danger}
                accessibilityLabel={`${t('common.delete')} ${l.name}`}
                onPress={() => setCart((prev) => prev.filter((c) => c.productId !== l.productId))}
              />
            </View>
          ))}
        </View>
      )}

      <View style={styles.cartSection}>
        <Text style={[typeScale.sm, { color: theme.textMuted, fontWeight: '600' }]}>{t('purchases.productList')}</Text>
        <Input
          value={search}
          onChangeText={runSearch}
          placeholder={t('purchases.searchToAdd')}
          left={<Icon name="search" size={16} color={theme.textFaint} />}
          returnKeyType="search"
        />
        <View style={styles.searchResults}>
          {results.map((item) => {
            const inCart = cart.some((l) => l.productId === item.id)
            return (
              <ListRow
                key={item.id}
                title={item.name}
                subtitle={t('purchases.costStock', { cost: fmtUZS(item.cost), stock: item.stock })}
                onPress={() => item.batchId && setQtyTarget(item)}
                right={<Icon name={inCart ? 'check' : 'plus'} size={20} color={inCart ? theme.success : theme.primary} />}
              />
            )
          })}
          {results.length === 0 && (
            <Text style={[typeScale.sm, { color: theme.textFaint, textAlign: 'center', paddingVertical: spacing.md }]}>
              {t('common.nothingFound')}
            </Text>
          )}
        </View>
      </View>

      {qtyTarget && (
        <QtyCostDialog
          product={qtyTarget}
          onClose={() => setQtyTarget(null)}
          onConfirm={(qty, unitCost) => {
            const batchId = qtyTarget.batchId
            if (!batchId) return
            setCart((prev) => [
              ...prev.filter((l) => l.productId !== qtyTarget.id),
              { productId: qtyTarget.id, batchId, name: qtyTarget.name, qty, unitCost },
            ])
            setQtyTarget(null)
            runSearch('')
          }}
        />
      )}
    </Sheet>
  )
}

function QtyCostDialog({
  product, onClose, onConfirm,
}: {
  product: ProductListItem
  onClose: () => void
  onConfirm: (qty: number, unitCost: number) => void
}) {
  const { t } = useTranslation()
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState(String(product.cost || ''))

  return (
    <Dialog
      visible
      onClose={onClose}
      title={product.name}
      actions={[
        { label: t('common.cancel'), onPress: onClose },
        {
          label: t('payment.add'),
          tone: 'primary',
          onPress: () => {
            const n = Number(qty)
            if (!n || n <= 0) {
              toast.error(t('purchases.enterQuantity'))
              return
            }
            onConfirm(n, Number(cost) || 0)
          },
        },
      ]}
    >
      <Input label={t('warehouse.quantity')} value={qty} onChangeText={setQty} keyboardType="numeric" autoFocus containerStyle={styles.gapTop} />
      <Input label={t('purchases.unitCost')} value={cost} onChangeText={setCost} keyboardType="numeric" containerStyle={styles.gapTop} />
    </Dialog>
  )
}

function ReceiveOrderSheet({
  order, onClose, onReceived,
}: {
  order: PurchaseListItem
  onClose: () => void
  onReceived: (location: StockLocation, checks: Array<{ itemId: number; receivedQty: number; unitCost?: number }>) => void
}) {
  const theme = useTheme()
  const { t } = useTranslation()
  const { repos } = getServices()
  const [items] = useState<PurchaseItemRow[]>(() => repos.purchases.items(order.id))
  const [location, setLocation] = useState<StockLocation>('shop')
  const [qtys, setQtys] = useState<Record<number, string>>(() =>
    Object.fromEntries(items.map((i) => [i.id, String(i.quantity)]))
  )

  return (
    <Sheet
      visible
      onClose={onClose}
      title={t('purchases.receiveTitle', { ref: order.referenceNumber ?? order.id })}
      footer={
        <View style={styles.actions}>
          <Button title={t('common.cancel')} variant="secondary" onPress={onClose} style={styles.flex1} />
          <Button
            title={t('purchases.markReceived')}
            onPress={() =>
              onReceived(
                location,
                items.map((item) => ({ itemId: item.id, receivedQty: Number(qtys[item.id]) || 0 }))
              )
            }
            style={styles.flex2}
          />
        </View>
      }
    >
      <Text style={[typeScale.sm, { color: theme.textMuted, fontWeight: '600' }]}>{t('purchases.receiveInto')}</Text>
      <View style={styles.chipRow}>
        <Chip label={t('warehouse.shop')} selected={location === 'shop'} onPress={() => setLocation('shop')} />
        <Chip label={t('warehouse.warehouseLabel')} selected={location === 'warehouse'} onPress={() => setLocation('warehouse')} />
      </View>

      <View style={styles.cartSection}>
        {items.map((item) => (
          <View key={item.id} style={[styles.cartRow, { borderColor: theme.border }]}>
            <View style={styles.flex1}>
              <Text style={[typeScale.sm, { color: theme.text }]}>{item.productName}</Text>
              <Text style={[typeScale.sm, { color: theme.textMuted }]}>{t('purchases.ordered', { count: item.quantity })}</Text>
            </View>
            <Input
              value={qtys[item.id] ?? ''}
              onChangeText={(v) => setQtys((prev) => ({ ...prev, [item.id]: v }))}
              keyboardType="numeric"
              containerStyle={styles.qtyInput}
            />
          </View>
        ))}
      </View>
    </Sheet>
  )
}

function OrderDetailSheet({ order, onClose }: { order: PurchaseListItem; onClose: () => void }) {
  const theme = useTheme()
  const { t } = useTranslation()
  const { repos } = getServices()
  const [items] = useState<PurchaseItemRow[]>(() => repos.purchases.items(order.id))

  return (
    <Sheet
      visible
      onClose={onClose}
      title={order.referenceNumber ?? `#${order.id}`}
      footer={<Button title={t('purchases.close')} variant="secondary" onPress={onClose} style={styles.gapTop} />}
    >
      <View style={styles.cartSection}>
        {items.map((item) => (
          <View key={item.id} style={[styles.cartRow, { borderColor: theme.border }]}>
            <View style={styles.flex1}>
              <Text style={[typeScale.sm, { color: theme.text, fontWeight: '600' }]} numberOfLines={2}>{item.productName}</Text>
              <Text style={[typeScale.xs, { color: theme.textMuted }]}>{item.quantity} × {fmtUZS(item.unitCost)}</Text>
            </View>
            <Text style={[typeScale.sm, { color: theme.text, fontWeight: '700' }]}>{fmtUZS(item.quantity * item.unitCost)}</Text>
          </View>
        ))}
        <View style={[styles.totalRow, { borderTopColor: theme.border }]}>
          <Text style={[typeScale.md, { color: theme.textMuted }]}>{t('purchases.orderTotal')}</Text>
          <Text style={[typeScale.moneyLg, styles.totalValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {fmtUZS(order.totalAmount)}
          </Text>
        </View>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  toolbar: { padding: spacing.md },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.sm },
  rowRight: { alignItems: 'flex-end', gap: spacing.xs },
  searchResults: { gap: spacing.xs, marginTop: spacing.sm },
  cartSection: { gap: spacing.sm, marginTop: spacing.md },
  cartRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    borderWidth: 1, borderRadius: 8, padding: spacing.sm,
  },
  qtyInput: { width: 80 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  gapTop: { marginTop: spacing.sm },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
  },
  totalValue: { flexShrink: 1, textAlign: 'right' },
})
